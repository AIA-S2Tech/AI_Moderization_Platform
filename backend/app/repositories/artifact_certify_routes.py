# Certifying an artifact version (S3-62). All routes need a valid access token.
#
#   POST /api/projects/:projectId/artifacts/:id/certify   certify the current (Reviewed) version
#
# Artifact design p5-p7, Certified Knowledge design p2-p3:
#   - Certification is a separate, authorized sign-off. It is not an automatic result of the
#     professional review. Until the certification authority is decided, the project lead
#     certifies ("certify" permission).
#   - Only a Reviewed artifact (READY_FOR_CERTIFICATION: accepted by the project lead) can be
#     certified. An Escalated one cannot, until the lead records a new decision (S3-61).
#   - The exact current version is certified, with the validation record, approved use,
#     limitations, the approver (the signed-in lead) and the date (set by the system).
#   - Its file is copied to the certified storage with the same SHA-256 (the database checks
#     it), so later changes to the artifact can never alter what was certified.
#   - The version's evidence is recorded as the certified item's sources.
#   - An earlier certified version of the same artifact is superseded: it stays in history but
#     is no longer offered for reuse.
#   - The artifact moves to Certified (written to artifact_status_history). A new version goes
#     back to review: revisions never inherit the approval.
#
# The older POST /certified-items (S2-32, "Add certified item") is project lead only as well
# (S3-78); it does not record approved use or limitations and does not supersede.

import logging
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from extensions import db
from app.repositories.artifact_details import _file, _names, _run_ids, _traceability
from app.repositories.artifact_upload_routes import _details
from app.repositories.certified_routes import APPROVAL_ROLE_BY_MEMBER_ROLE, _copy_stored_file, _type_labels
from app.repositories.constants import STORAGE_PROVIDER
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import require_evidence_permission
from app.repositories.evidence_routes import _current_user_id
from app.repositories.models import (
    Artifact,
    ArtifactStatusHistory,
    ArtifactVersion,
    CertifiedItem,
    CertifiedItemApproval,
    EvidenceItem,
    File,
)
from app.repositories.status_maps import (
    ARTIFACT_STATUS_LABELS,
    CERTIFIED_CURRENT_STATUSES,
    CERTIFIED_STATUS_LABELS,
)
from app.repositories.storage import delete_stored_file

artifact_certify_bp = Blueprint("artifact_certify", __name__)

TEXT_MAX = 5000
READY = "READY_FOR_CERTIFICATION"


def _iso(value):
    return value.isoformat() if value else None


def _text(data, name, errors, required_message=None):
    value = data.get(name)
    if value is not None and not isinstance(value, str):
        errors[name] = ["Must be text."]
        return None
    value = (value or "").replace("\x00", "").strip()
    if len(value) > TEXT_MAX:
        errors[name] = [f"Must be {TEXT_MAX} characters or fewer."]
    elif not value and required_message:
        errors[name] = [required_message]
    return value or None


def dump_certified_item(item):
    names = _names([item.certified_by])
    return {
        "id": item.id,
        "artifactId": item.artifact_id,
        "versionId": item.artifact_version_id,
        "version": item.version_label,
        "name": item.name,
        "type": item.item_type,
        "typeLabel": _type_labels().get(item.item_type, item.item_type),
        "status": item.status,
        "statusLabel": CERTIFIED_STATUS_LABELS[item.status],
        "certifiedAt": _iso(item.certified_at),
        "certifiedBy": item.certified_by,
        "certifiedByName": names.get(item.certified_by),
        "validationRecord": item.notes,
        "approvedUse": item.approved_use,
        "limitations": item.limitations,
        "supersedesId": item.supersedes_id,
        "sourceEvidenceIds": sorted(e.id for e in item.sources),
        "snapshot": _file(item.snapshot_file),
    }


@artifact_certify_bp.route("/artifacts/<int:artifact_id>/certify", methods=["POST"])
@jwt_required()
@require_evidence_permission("certify")
def certify(project_id, artifact_id):
    """
    JSON:
      validationRecord  the technical / business validation done (required, up to 5000)
      approvedUse       what the certified version may be used for (required, up to 5000)
      limitations       what it must not be used for (optional, up to 5000)
      versionId         optional: the version shown on the screen. Must be the current version
    Approver (the signed-in user) and date are set by the system.
    Returns { certifiedItem, artifact }, 201.
    409: SUPPORTING_FILE, ARTIFACT_ESCALATED, NOT_REVIEWED, NO_FILE, NOT_CURRENT_VERSION,
         ALREADY_CERTIFIED, FILE_NOT_AVAILABLE.
    """
    # Locked, so that a new version or a decision cannot come in between.
    artifact = (
        Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).with_for_update().first()
    )
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")

    def refuse(message, status, details=None, code=None):
        db.session.rollback()  # releases the lock
        return _error(message, status, details, code=code)

    if artifact.parent_artifact_id:
        return refuse(
            "Supporting files are certified as part of the artifact they support.", 409, code="SUPPORTING_FILE"
        )
    if artifact.status == "ESCALATED":
        return refuse(
            "This artifact is escalated. It cannot be certified until the project lead records a new "
            "decision that resolves the escalation.",
            409,
            code="ARTIFACT_ESCALATED",
        )
    if artifact.status != READY:
        label = ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status)
        return refuse(
            f"Only a Reviewed artifact (accepted by the project lead) can be certified. This artifact is {label}.",
            409,
            code="NOT_REVIEWED",
        )
    version = artifact.current_version
    if version is None or version.file is None:
        return refuse("This artifact has no stored file to certify.", 409, code="NO_FILE")

    data = request.get_json(silent=True) if request.is_json else None
    data = data if isinstance(data, dict) else {}
    errors = {}
    validation = _text(data, "validationRecord", errors, "Enter the validation that was done.")
    approved_use = _text(data, "approvedUse", errors, "Enter what this version is approved to be used for.")
    limitations = _text(data, "limitations", errors)

    shown = data.get("versionId")
    if shown not in (None, "") and str(shown) != str(version.id):
        return refuse(
            f"A newer version ({version.version_label}) has been uploaded. Only the current version can be certified.",
            409,
            {"currentVersionId": version.id},
            code="NOT_CURRENT_VERSION",
        )
    if errors:
        return refuse("Invalid certification", 400, errors)

    if CertifiedItem.query.filter_by(artifact_version_id=version.id).first():
        return refuse(f"{version.version_label} is already certified.", 409, code="ALREADY_CERTIFIED")
    source = version.file
    if source.upload_status != "AVAILABLE" or source.storage_provider != STORAGE_PROVIDER:
        return refuse("The artifact file is not available to copy.", 409, code="FILE_NOT_AVAILABLE")

    # The evidence behind this exact version: what its run was supplied, or the linked evidence.
    versions = ArtifactVersion.query.filter_by(artifact_id=artifact.id).all()
    trace = _traceability(artifact, _run_ids(artifact, versions), version)
    evidence_ids = [e["id"] for e in trace["evidence"]]
    evidence = EvidenceItem.query.filter(EvidenceItem.id.in_(evidence_ids)).all() if evidence_ids else []

    user_id = _current_user_id()
    try:
        key, sha256, size = _copy_stored_file(source, project_id)
    except (OSError, ValueError):
        db.session.rollback()
        logging.exception("Copying the artifact file failed (artifact %s)", artifact.id)
        return _error("Could not copy the artifact file. Please try again.", 500)

    try:
        now = datetime.now(timezone.utc)
        snapshot = File(
            project_id=project_id,
            original_name=source.original_name,
            extension=source.extension,
            mime_type=source.mime_type,
            size_bytes=size,
            sha256=sha256,
            storage_provider=STORAGE_PROVIDER,
            storage_key=key,
            repository_type="CERTIFIED",
            upload_status="AVAILABLE",
            verified_at=now,
            uploaded_by=user_id,
        )
        # Earlier certified versions of this artifact are no longer current. Locked, so that one
        # being withdrawn at the same time is not also marked superseded.
        earlier = (
            CertifiedItem.query.filter(
                CertifiedItem.artifact_id == artifact.id, CertifiedItem.status.in_(CERTIFIED_CURRENT_STATUSES)
            )
            .order_by(CertifiedItem.certified_at.desc(), CertifiedItem.id.desc())
            .with_for_update()
            .all()
        )
        for old in earlier:
            old.status = "SUPERSEDED"
        item = CertifiedItem(
            project_id=project_id,
            capability_id=artifact.capability_id,
            artifact=artifact,
            artifact_version=version,
            snapshot_file=snapshot,
            name=artifact.name,
            item_type=artifact.artifact_type,
            version_label=version.version_label,
            status="CERTIFIED",
            certified_at=now,
            certified_by=user_id,
            supersedes_id=earlier[0].id if earlier else None,
            notes=validation,
            approved_use=approved_use,
            limitations=limitations,
        )
        item.approvals.append(
            CertifiedItemApproval(approver_id=user_id, approval_role=APPROVAL_ROLE_BY_MEMBER_ROLE["LEAD"])
        )
        item.sources.extend(evidence)
        artifact.status_history.append(
            ArtifactStatusHistory(
                from_status=artifact.status,
                to_status="CERTIFIED",
                comment=f"Certified {version.version_label}",
                changed_by=user_id,
            )
        )
        artifact.status = "CERTIFIED"
        db.session.add(item)
        db.session.commit()
    except Exception:
        db.session.rollback()
        delete_stored_file(key)  # don't leave an orphan copy behind
        logging.exception("Certifying artifact %s failed (project %s)", artifact_id, project_id)
        return _error("Could not certify this version. Please try again.", 500)

    logging.info(
        "Artifact %s %s certified as item %s by user %s", artifact.id, version.version_label, item.id, user_id
    )
    return jsonify({"certifiedItem": dump_certified_item(item), "artifact": _details(artifact)}), 201
