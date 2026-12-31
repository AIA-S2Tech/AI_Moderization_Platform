# Certified Knowledge APIs (S2-32). All routes need a valid access token.
#
#   GET  /api/projects/:projectId/certified-items    list (search, filters, paging)
#   POST /api/projects/:projectId/certified-items    promote an artifact to certified knowledge
#
# The list is the Certified Knowledge library (S3-68, Certified p1): current certified versions
# only, unless ?status asks for history. Detail, download and withdraw are in
# certified_item_routes.py.
#
# Promoting certifies the artifact's current version (Database Design v2):
#   - certified_items row: version, certified date, certified by, type
#   - certified_item_approvals row: the approver and their approval role
#   - certified_item_sources rows: the source evidence (traceability)
#   - a frozen copy of the version's file, stored as a new CERTIFIED `files` row with the
#     same SHA-256 (the script requires it, so later changes to the artifact can never
#     alter what was certified)
#   - the artifact moves to CERTIFIED (written to artifact_status_history)
#
# Only the project lead can promote ("certify", S3-78), as for POST /artifacts/:id/certify.
# The approver must be a project member with the LEAD, SME or APPROVER role; the role is
# stored as the approval role (LEAD → PRACTITIONER_LEAD, SME → SME, APPROVER → CLIENT_APPROVER).

import hashlib
import logging
import shutil
from datetime import date, datetime, time, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from marshmallow import ValidationError
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from app.core.models import Capability, ProjectMember
from app.projects.schemas import user_display_name
from app.repositories.constants import STORAGE_PROVIDER
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    _current_user_id,
    _error,
    _has_stored_file,
    _positive_int,
)
from app.repositories.models import (
    ARTIFACT_TYPE,
    Artifact,
    ArtifactStatusHistory,
    ArtifactVersion,
    CertifiedItem,
    CertifiedItemApproval,
    EvidenceItem,
    File,
    LookupValue,
)
from app.repositories.seed import _seed_prefix
from app.repositories.status_maps import CERTIFIED_CURRENT_STATUSES, CERTIFIED_STATUS_LABELS
from app.repositories.storage import delete_stored_file, resolve_stored_file, storage_key, storage_root

certified_bp = Blueprint("certified", __name__)

READY_STATUS = "READY_FOR_CERTIFICATION"

# Project role of the approver → certified_item_approvals.approval_role
APPROVAL_ROLE_BY_MEMBER_ROLE = {
    "LEAD": "PRACTITIONER_LEAD",
    "SME": "SME",
    "APPROVER": "CLIENT_APPROVER",
}

VERSION_MAX = 20


def _dump_certified(item, type_labels):
    snapshot = item.snapshot_file
    return {
        "id": item.id,
        "name": item.name,
        "capability": item.capability.code,
        "type": item.item_type,
        "typeLabel": type_labels.get(item.item_type, item.item_type),
        "version": item.version_label,
        "status": item.status,
        "statusLabel": CERTIFIED_STATUS_LABELS[item.status],
        "certifiedDate": item.certified_at.astimezone(timezone.utc).date().isoformat(),
        "approvers": [
            {"id": a.approver_id, "name": user_display_name(a.approver), "role": a.approval_role}
            for a in item.approvals
        ],
        "sourceEvidenceIds": sorted(e.id for e in item.sources),
        "artifactId": item.artifact_id,
        "fileType": snapshot.extension if snapshot else None,
        "hasFile": _has_stored_file(snapshot) if snapshot else False,
    }


def _type_labels():
    return LookupValue.labels(ARTIFACT_TYPE)[ARTIFACT_TYPE]


# ── List ────────────────────────────────────────────────────────────────
@certified_bp.route("", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_certified(project_id):
    """
    Query parameters (all optional):
      search      text in the name (case-insensitive)
      capability  workspace code, e.g. legacy-discovery (the "methodology area" filter)
      type        item type code (lookup ARTIFACT_TYPE), e.g. REPORT
      status      default: the current certified versions (Certified, Decision Ready) - the
                  library. SUPERSEDED, WITHDRAWN, CERTIFIED, DECISION_READY or ALL for
                  history; superseded and withdrawn ones are not for client viewers (403).
      page        1-based, default 1
      pageSize    default 10, max 100
    Newest certified date first.
    """
    try:
        page = _positive_int("page", 1)
        page_size = _positive_int("pageSize", DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
    except ValidationError as err:
        return _error("Invalid query parameters", 400, err.messages)

    status = (request.args.get("status") or "").strip().upper()
    if status and status != "ALL" and status not in CERTIFIED_STATUS_LABELS:
        return _error(
            "Invalid query parameters",
            400,
            {"status": [f"Must be one of: {', '.join([*CERTIFIED_STATUS_LABELS, 'ALL'])}."]},
        )
    history = status == "ALL" or (status and status not in CERTIFIED_CURRENT_STATUSES)
    if history and not has_permission(project_id, "view_certified_history"):
        return _error(
            "Your project role can see current certified versions only.", 403, code="HISTORY_NOT_ALLOWED"
        )

    query = CertifiedItem.query.filter_by(project_id=project_id)
    if not status:
        query = query.filter(CertifiedItem.status.in_(CERTIFIED_CURRENT_STATUSES))
    elif status != "ALL":
        query = query.filter(CertifiedItem.status == status)

    search = (request.args.get("search") or "").strip()
    if search:
        query = query.filter(CertifiedItem.name.icontains(search, autoescape=True))
    item_type = request.args.get("type")
    if item_type:
        query = query.filter(CertifiedItem.item_type == item_type)
    capability = request.args.get("capability")
    if capability:
        query = query.join(Capability, Capability.id == CertifiedItem.capability_id).filter(
            Capability.code == capability
        )

    total = query.count()
    items = (
        query.options(
            joinedload(CertifiedItem.capability),
            joinedload(CertifiedItem.snapshot_file),
            selectinload(CertifiedItem.approvals).joinedload(CertifiedItemApproval.approver),
            selectinload(CertifiedItem.sources),
        )
        .order_by(CertifiedItem.certified_at.desc(), CertifiedItem.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    labels = _type_labels()
    return jsonify({
        "data": [_dump_certified(item, labels) for item in items],
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": (total + page_size - 1) // page_size,
        },
    }), 200


# ── Promote an artifact ─────────────────────────────────────────────────
def _approval_role(project_id, user_id):
    """The approval role of a project member, or None if they cannot approve."""
    roles = {
        m.project_role
        for m in ProjectMember.query.filter_by(project_id=project_id, user_id=user_id)
    }
    for member_role, approval_role in APPROVAL_ROLE_BY_MEMBER_ROLE.items():
        if member_role in roles:
            return approval_role
    return None


def _copy_stored_file(source, project_id):
    """
    Copy the artifact version's stored file into the certified folder.
    Returns (storage key, sha256, size) of the copy. The SHA-256 is checked against the
    source row, so the copy is exactly the version that was reviewed.
    Seed files have no bytes behind them (see seed.py); their copy is a row only.
    """
    if source.storage_key.startswith(_seed_prefix(project_id)):
        return f"{_seed_prefix(project_id)}certified/{source.id}-{source.sha256[:16]}.{source.extension}", source.sha256, source.size_bytes

    path = resolve_stored_file(source.storage_key)
    if not path:
        raise FileNotFoundError(source.storage_key)
    key = storage_key(project_id, "CERTIFIED", source.extension)
    target = storage_root() / key
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, target)

    digest = hashlib.sha256()
    with open(target, "rb") as copied:
        for chunk in iter(lambda: copied.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != source.sha256:
        target.unlink(missing_ok=True)
        raise ValueError("The stored artifact file does not match its SHA-256")
    return key, source.sha256, target.stat().st_size


@certified_bp.route("", methods=["POST"])
@jwt_required()
@require_evidence_permission("certify")  # S3-78: the project lead, as for POST /artifacts/:id/certify
def certify_artifact(project_id):
    """
    JSON body:
      artifactId     artifact to certify (required) – must be Reviewed (READY_FOR_CERTIFICATION)
      version        certified version label (required), e.g. v1.0
      approverId     user id of the approver (required) – a LEAD, SME or APPROVER member
      certifiedDate  YYYY-MM-DD (required)
      type           item type code (required, lookup ARTIFACT_TYPE), e.g. REPORT
      evidenceIds    source evidence ids (required, at least one)
    The artifact's current version is certified. 409 if the artifact is not
    Reviewed or that version is already certified. Project lead only (S3-78).
    """
    body = request.get_json(silent=True) or {}

    def text(name):
        value = body.get(name)
        return value.strip() if isinstance(value, str) else ""

    errors = {}

    artifact = None
    artifact_id = body.get("artifactId")
    if not isinstance(artifact_id, int) or isinstance(artifact_id, bool):
        errors["artifactId"] = ["Select an artifact."]
    else:
        artifact = (
            Artifact.query.options(joinedload(Artifact.current_version).joinedload(ArtifactVersion.file))
            .filter_by(id=artifact_id, project_id=project_id, deleted_at=None)
            .first()
        )
        if not artifact:
            errors["artifactId"] = ["Artifact not found."]

    version = text("version")
    if not version:
        errors["version"] = ["Version is required."]
    elif len(version) > VERSION_MAX:
        errors["version"] = [f"Must be {VERSION_MAX} characters or fewer."]

    approver_id = body.get("approverId")
    approval_role = None
    if not isinstance(approver_id, int) or isinstance(approver_id, bool):
        errors["approverId"] = ["Select an approver."]
    else:
        approval_role = _approval_role(project_id, approver_id)
        if not approval_role:
            errors["approverId"] = ["The approver must be a project lead, SME or approver on this project."]

    certified_on = None
    try:
        certified_on = date.fromisoformat(text("certifiedDate"))
    except ValueError:
        errors["certifiedDate"] = ["Must be a date as YYYY-MM-DD."]

    item_type = text("type")
    allowed_types = LookupValue.active_codes(ARTIFACT_TYPE)
    if item_type not in allowed_types:
        errors["type"] = [f"Must be one of: {', '.join(allowed_types)}."]

    evidence = []
    evidence_ids = body.get("evidenceIds")
    if (
        not isinstance(evidence_ids, list)
        or not evidence_ids
        or not all(isinstance(i, int) and not isinstance(i, bool) for i in evidence_ids)
    ):
        errors["evidenceIds"] = ["Link at least one source evidence."]
    else:
        wanted = set(evidence_ids)
        evidence = EvidenceItem.query.filter(
            EvidenceItem.id.in_(wanted), EvidenceItem.project_id == project_id, EvidenceItem.deleted_at.is_(None)
        ).all()
        missing = sorted(wanted - {e.id for e in evidence})
        if missing:
            errors["evidenceIds"] = [f"Evidence not found: {', '.join(map(str, missing))}."]

    if errors:
        return _error("Invalid certified item", 400, errors)

    if artifact.status != READY_STATUS:
        return _error("Only artifacts that are Reviewed can be certified", 409)
    version_row = artifact.current_version
    if not version_row or not version_row.file:
        return _error("The artifact has no stored version to certify", 409)
    if CertifiedItem.query.filter_by(artifact_version_id=version_row.id).first():
        return _error("This artifact version is already certified", 409)

    source = version_row.file
    if source.upload_status != "AVAILABLE":
        return _error("The artifact file is not available", 409)
    if source.storage_provider != STORAGE_PROVIDER:
        return _error("Certifying files from remote storage is not supported yet", 501)

    user_id = _current_user_id()
    try:
        key, sha256, size = _copy_stored_file(source, project_id)
    except (OSError, ValueError):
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
        item = CertifiedItem(
            project_id=project_id,
            capability_id=artifact.capability_id,
            artifact=artifact,
            artifact_version=version_row,
            snapshot_file=snapshot,
            name=artifact.name,
            item_type=item_type,
            version_label=version,
            # Midday UTC, so the date reads the same in every time zone.
            certified_at=datetime.combine(certified_on, time(12), tzinfo=timezone.utc),
            certified_by=user_id,
        )
        item.approvals.append(CertifiedItemApproval(approver_id=approver_id, approval_role=approval_role))
        item.sources.extend(evidence)
        artifact.status_history.append(
            ArtifactStatusHistory(from_status=artifact.status, to_status="CERTIFIED", changed_by=user_id)
        )
        artifact.status = "CERTIFIED"
        db.session.add(item)
        db.session.commit()
    except Exception:
        db.session.rollback()
        delete_stored_file(key)  # don't leave an orphan copy behind
        logging.exception("Certifying artifact %s failed (project %s)", artifact.id, project_id)
        return _error("Could not certify the item. Please try again.", 500)

    logging.info("Artifact %s certified as item %s by user %s", artifact.id, item.id, user_id)
    return jsonify(_dump_certified(item, _type_labels())), 201
