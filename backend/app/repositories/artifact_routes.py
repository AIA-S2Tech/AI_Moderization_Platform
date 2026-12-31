# Working / Generated Artifact APIs (S2-32, S3-32). All routes need a valid access token.
#
#   GET   /api/projects/:projectId/artifacts               list (search, filters, paging)
#   GET   /api/projects/:projectId/artifacts/:id           details: versions, reviews, traceability
#   POST  /api/projects/:projectId/artifact-folders        create a folder ("+ New Folder")
#   PATCH /api/projects/:projectId/artifacts/:id/status    Generated → In Review only (see below)
#
# Details are built in artifact_details.py.
# Status and type are codes (IN_REVIEW, REPORT, …); responses also carry the label to show.
# Every status change is written to artifact_status_history (who, when).
# Soft-deleted artifacts / folders are left out.
#
# Roles (S3-78, evidence_permissions.py): list and details for project members ("view");
# new folder for LEAD and PRACTITIONER ("upload"); Generated → In Review for LEAD and
# PRACTITIONER ("start_review").

import logging
from datetime import timezone

from flask import Blueprint, jsonify, request
from marshmallow import ValidationError
from flask_jwt_extended import jwt_required
from sqlalchemy.orm import joinedload

from extensions import db
from app.core.models import Capability
from app.projects.schemas import user_display_name
from app.repositories.artifact_details import artifact_details
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    _current_user_id,
    _error,
    _positive_int,
)
from app.repositories.models import (
    ARTIFACT_TYPE,
    Artifact,
    ArtifactFolder,
    ArtifactStatusHistory,
    ArtifactVersion,
    LookupValue,
)
from app.repositories.status_maps import (
    ARTIFACT_ORIGIN_LABELS,
    ARTIFACT_PROVENANCE_LABELS,
    ARTIFACT_STATUS_LABELS,
)
from app.scope.models import Deliverable

artifacts_bp = Blueprint("artifacts", __name__)

# A plain status change only starts the review: Generated → In Review (S2-32).
# The later statuses come from the review flow only (S3-61): Reviewed, Revision Required and
# Escalated from the project lead's review outcome, Certified from certification. So an
# artifact can never be accepted or certified around a review, or out of an escalation.
NEXT_STATUS = {
    "GENERATED": "IN_REVIEW",
}
REVIEW_FLOW_STATUSES = ("REVISED", "READY_FOR_CERTIFICATION", "REVISION_REQUIRED", "ESCALATED", "CERTIFIED")

FOLDER_NAME_MAX = 150
MAX_PAGE = 1_000_000        # a larger offset does not fit in the database


def _date(value):
    return value.astimezone(timezone.utc).date().isoformat() if value else None


def _text_param(name):
    """A text query parameter; PostgreSQL text cannot hold NUL characters."""
    return (request.args.get(name) or "").replace("\x00", "").strip()


def _deliverables(artifacts):
    """{deliverable id: Deliverable} of these artifacts."""
    ids = {a.deliverable_id for a in artifacts if a.deliverable_id}
    return {d.id: d for d in Deliverable.query.filter(Deliverable.id.in_(ids))} if ids else {}


def _dump_artifact(artifact, type_labels, deliverables):
    version = artifact.current_version
    file = version.file if version else None
    deliverable = deliverables.get(artifact.deliverable_id)
    parent = artifact.parent
    return {
        "id": artifact.id,
        "displayId": artifact.display_id,                     # AR-001
        "name": artifact.name,
        "type": artifact.artifact_type,
        "typeLabel": type_labels.get(artifact.artifact_type, artifact.artifact_type),
        "status": artifact.status,
        "statusLabel": ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status),
        "capability": artifact.capability.code,
        "capabilityName": artifact.capability.name,
        # Association: the deliverable, and for a supporting file the artifact it supports.
        "deliverable": {"id": deliverable.code, "name": deliverable.name} if deliverable else None,
        "parentArtifact": {"id": parent.id, "displayId": parent.display_id, "name": parent.name} if parent else None,
        "origin": artifact.origin,
        "originLabel": ARTIFACT_ORIGIN_LABELS[artifact.origin],
        "provenanceStatus": artifact.provenance_status,       # INCOMPLETE: show the label
        "provenanceLabel": ARTIFACT_PROVENANCE_LABELS[artifact.provenance_status],
        "folderId": artifact.folder_id,
        "version": artifact.current_version_label,
        "fileType": file.extension if file else None,
        "owner": user_display_name(artifact.owner) if artifact.owner else None,
        "lastUpdated": _date(artifact.updated_at),
    }


def _type_labels():
    return LookupValue.labels(ARTIFACT_TYPE)[ARTIFACT_TYPE]


# ── List ────────────────────────────────────────────────────────────────
@artifacts_bp.route("/artifacts", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")  # S3-78: project members only
def list_artifacts(project_id):
    """
    Query parameters (all optional):
      search      text in the name or the artifact ID, e.g. AR-001 (case-insensitive)
      capability  workspace code, e.g. legacy-discovery
      deliverable deliverable code, e.g. business-rule-catalog
      status      status code, e.g. IN_REVIEW
      page        1-based, default 1
      pageSize    default 10, max 100
    Newest change first (Last Updated).
    """

    try:
        page = _positive_int("page", 1, MAX_PAGE)
        page_size = _positive_int("pageSize", DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
        status = request.args.get("status")
        if status and status not in ARTIFACT_STATUS_LABELS:
            raise ValidationError({"status": [f"Must be one of: {', '.join(ARTIFACT_STATUS_LABELS)}."]})
    except ValidationError as err:
        return _error("Invalid query parameters", 400, err.messages)

    query = Artifact.query.filter_by(project_id=project_id, deleted_at=None)

    search = _text_param("search")
    if search:
        query = query.filter(
            db.or_(
                Artifact.name.icontains(search, autoescape=True),
                Artifact.display_id.icontains(search, autoescape=True),
            )
        )
    if status:
        query = query.filter(Artifact.status == status)
    capability = _text_param("capability")
    if capability:
        query = query.join(Capability, Capability.id == Artifact.capability_id).filter(Capability.code == capability)
    deliverable = _text_param("deliverable")
    if deliverable:
        # The same code exists once per methodology version.
        ids = db.select(Deliverable.id).where(Deliverable.code == deliverable)
        query = query.filter(Artifact.deliverable_id.in_(ids))

    total = query.count()
    items = (
        query.options(
            joinedload(Artifact.capability),
            joinedload(Artifact.owner),
            joinedload(Artifact.parent),
            joinedload(Artifact.current_version).joinedload(ArtifactVersion.file),
        )
        .order_by(Artifact.updated_at.desc(), Artifact.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    labels = _type_labels()
    deliverables = _deliverables(items)
    return jsonify({
        "data": [_dump_artifact(a, labels, deliverables) for a in items],
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": (total + page_size - 1) // page_size,
        },
    }), 200


# ── Details ─────────────────────────────────────────────────────────────
@artifacts_bp.route("/artifacts/<int:artifact_id>", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")  # any project member; reviews are hidden from client viewers
def get_artifact(project_id, artifact_id):
    """
    The list row plus: description, created by / at, file, versions (newest first; origin,
    parent, status, review history), supportingFiles, statusHistory (newest first) and the
    traceability of the current version (run, prompt, evidence baseline, evidence, parent).
    Anything that was not recorded is null.
    """
    artifact = Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).first()
    if not artifact:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")

    labels = _type_labels()
    return jsonify({
        **_dump_artifact(artifact, labels, _deliverables([artifact])),
        **artifact_details(artifact, labels, has_permission(project_id, "view_reviews")),
    }), 200


# ── New folder ──────────────────────────────────────────────────────────
@artifacts_bp.route("/artifact-folders", methods=["POST"])
@jwt_required()
@require_evidence_permission("upload")  # S3-78: the roles that add artifacts (LEAD, PRACTITIONER)
def create_folder(project_id):
    """
    JSON body:
      name        folder name (required, up to 150 characters)
      capability  workspace code (required), e.g. legacy-discovery
    The folder is created at the top level. The name must be unique among the project's
    top-level folders (case-insensitive) – 409 otherwise.
    """

    body = request.get_json(silent=True) or {}
    name = body.get("name").strip() if isinstance(body.get("name"), str) else ""
    code = body.get("capability").strip() if isinstance(body.get("capability"), str) else ""

    errors = {}
    if not name:
        errors["name"] = ["Folder name is required."]
    elif len(name) > FOLDER_NAME_MAX:
        errors["name"] = [f"Must be {FOLDER_NAME_MAX} characters or fewer."]
    capability = Capability.query.filter_by(code=code, is_active=True).first() if code else None
    if not capability:
        codes = [c.code for c in Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no)]
        errors["capability"] = [f"Must be one of: {', '.join(codes)}."]
    if errors:
        return _error("Invalid folder", 400, errors)

    duplicate = ArtifactFolder.query.filter(
        ArtifactFolder.project_id == project_id,
        ArtifactFolder.parent_id.is_(None),
        ArtifactFolder.deleted_at.is_(None),
        db.func.lower(ArtifactFolder.name) == name.lower(),
    ).first()
    if duplicate:
        return _error("A folder with this name already exists", 409, {"name": ["A folder with this name already exists."]})

    user_id = _current_user_id()
    folder = ArtifactFolder(project_id=project_id, capability=capability, name=name, created_by=user_id)
    db.session.add(folder)
    db.session.commit()

    logging.info("Artifact folder %s created in project %s by user %s", folder.id, project_id, user_id)
    return jsonify({
        "id": folder.id,
        "projectId": folder.project_id,
        "name": folder.name,
        "capability": capability.code,
        "parentId": folder.parent_id,
        "createdAt": folder.created_at.isoformat() if folder.created_at else None,
    }), 201


# ── Status change ───────────────────────────────────────────────────────
@artifacts_bp.route("/artifacts/<int:artifact_id>/status", methods=["PATCH"])
@jwt_required()
@require_evidence_permission("start_review")  # S3-78
def change_status(project_id, artifact_id):
    """
    JSON body:
      status   IN_REVIEW (required)
    Only GENERATED → IN_REVIEW is allowed here; anything else is 409. Reviewed, Revision
    Required and Escalated are recorded with the project lead's review outcome
    (POST /artifacts/:id/dispositions), Certified with POST /artifacts/:id/certify
    (409 USE_REVIEW_FLOW).
    """
    artifact = Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).first()
    if not artifact:
        return _error("Artifact not found", 404)

    body = request.get_json(silent=True) or {}
    new_status = body.get("status")
    if isinstance(new_status, str) and new_status in REVIEW_FLOW_STATUSES:
        return _error(
            "This status is set by the review flow: the project lead's review outcome or certification.",
            409,
            code="USE_REVIEW_FLOW",
        )
    if not isinstance(new_status, str) or new_status not in NEXT_STATUS.values():
        return _error("Invalid status change", 400, {"status": [f"Must be one of: {', '.join(NEXT_STATUS.values())}."]})

    if NEXT_STATUS.get(artifact.status) != new_status:
        current = ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status)
        target = ARTIFACT_STATUS_LABELS[new_status]
        return _error(f"An artifact in {current} cannot move to {target}", 409)

    user_id = _current_user_id()
    artifact.status_history.append(
        ArtifactStatusHistory(from_status=artifact.status, to_status=new_status, changed_by=user_id)
    )
    artifact.status = new_status
    db.session.commit()

    logging.info("Artifact %s moved to %s by user %s", artifact.id, new_status, user_id)
    return jsonify(_dump_artifact(artifact, _type_labels(), _deliverables([artifact]))), 200
