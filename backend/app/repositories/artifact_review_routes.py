# Review assignment APIs (S3-38). All routes need a valid access token.
#
#   GET  /api/projects/:projectId/artifact-reviewers                           who can be assigned
#   POST /api/projects/:projectId/artifacts/:id/assignments                    assign a review
#   POST /api/projects/:projectId/artifacts/:id/assignments/:assignmentId/cancel
#   GET  /api/projects/:projectId/my-review-assignments                        the signed-in reviewer's list
#   GET  /api/projects/:projectId/artifacts/:id/review-files/:fileId/download  open a document of a review
#
# Artifact design p3 (Assign Professional Review):
#   - The assignment is for one exact version, which is locked: it is always the artifact's
#     current version at the time of assigning.
#   - One or more reviewers; each gets an assignment of their own and submits independently.
#   - Review instructions, an optional due date and optional supporting documents (checklist,
#     scorecard, instructions). The documents are stored once and attached to every
#     reviewer's assignment.
#   - The artifact moves to In Review (written to the status history).
#   - Client viewers cannot see review instructions or documents ("view_reviews").
# Design p6: supporting files are reviewed as part of their parent, so they are not assigned
# on their own. Escalated, Reviewed and Certified artifacts cannot be assigned; after
# Revision Required a new version has to be uploaded first.
#
# Who may assign and cancel: "assign_review" in evidence_permissions.py (the project lead).
# Who may be a reviewer: REVIEWER_ROLES there. Role checks are reviewed in S3-78.

import logging
from datetime import date

from flask import Blueprint, jsonify, request, send_file
from flask_jwt_extended import jwt_required
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from app.core.models import ProjectMember
from app.projects.schemas import user_display_name
from app.repositories.constants import STORAGE_PROVIDER
from app.repositories.artifact_upload_routes import (
    _Invalid,
    _check_upload_name,
    _details,
    _save,
    _store,
)
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import REVIEWER_ROLES, require_evidence_permission
from app.repositories.evidence_routes import _check_files, _current_user_id
from app.repositories.models import (
    Artifact,
    ArtifactReview,
    ArtifactReviewAssignment,
    ArtifactReviewFile,
    ArtifactStatusHistory,
)
from app.repositories.status_maps import (
    ARTIFACT_STATUS_LABELS,
    REVIEW_ASSIGNMENT_STATUS_LABELS,
    REVIEW_FILE_KIND_LABELS,
)
from app.repositories.storage import original_name, resolve_stored_file
from app.users.models import User

artifact_reviews_bp = Blueprint("artifact_reviews", __name__)

INSTRUCTIONS_MAX = 5000
MAX_REVIEWERS = 20
MAX_DOCUMENTS = 10
ID_MAX = 2**63 - 1                   # BIGINT

# Statuses an artifact can be assigned for review from.
ASSIGNABLE = ("GENERATED", "IN_REVIEW", "DRAFT", "REVISED", "PENDING_SME")
NOT_ASSIGNABLE_REASON = {
    "AVAILABLE": "Supporting files are reviewed as part of the artifact they support.",
    "REVISION_REQUIRED": "Revision is required: upload a new version, then assign its review.",
    "ESCALATED": "This artifact is escalated. The project lead has to resolve the escalation first.",
    "READY_FOR_CERTIFICATION": "This version has already been reviewed and accepted.",
    "CERTIFIED": "This version is certified. Upload a new version to review changes.",
    "REJECTED": "This artifact was rejected.",
}
OPEN = ("ASSIGNED", "IN_PROGRESS")   # assignments that can still be cancelled


def _iso(value):
    return value.isoformat() if value else None


def _reviewers(project_id):
    """{user id: [roles]} of the active project members who may review."""
    rows = ProjectMember.query.join(User, User.id == ProjectMember.user_id).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.project_role.in_(REVIEWER_ROLES),
        User.is_active.is_(True),
    )
    reviewers = {}
    for row in rows:
        reviewers.setdefault(row.user_id, []).append(row.project_role)
    return reviewers


def _users(ids):
    if not ids:
        return {}
    return {u.id: u for u in User.query.options(joinedload(User.profile)).filter(User.id.in_(ids))}


# ── Reviewer list ───────────────────────────────────────────────────────
@artifact_reviews_bp.route("/artifact-reviewers", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_reviewers(project_id):
    """Project members who can be assigned a review: [{ id, name, email, roles }], by name.
    For ReviewerMultiSelect: options = data.map(r => ({ value: r.id, label: r.name }))."""
    reviewers = _reviewers(project_id)
    users = _users(reviewers)
    rows = [
        {"id": uid, "name": user_display_name(users[uid]), "email": users[uid].email, "roles": sorted(roles)}
        for uid, roles in reviewers.items()
    ]
    return jsonify({"data": sorted(rows, key=lambda r: r["name"].lower())}), 200


# ── Assign ──────────────────────────────────────────────────────────────
def _field(data, name):
    value = data.get(name)
    if isinstance(value, str):
        value = value.replace("\x00", "").strip()
    return value if value not in ("", None) else None


def _request_data():
    """JSON body, or the form fields of a multipart request (with documents).
    reviewerIds may be a list, repeated form fields or "3,5"."""
    if request.is_json:
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}
    data = {key: request.form.get(key) for key in request.form}
    data["reviewerIds"] = request.form.getlist("reviewerIds")
    return data


def _reviewer_ids(raw, errors):
    if not isinstance(raw, list):
        raw = [] if raw in (None, "") else [raw]
    parts, bad = [], False
    for value in raw:
        if isinstance(value, bool) or not isinstance(value, (str, int)):
            bad = True
        else:
            parts.extend(str(value).split(","))
    ids = []
    for part in (p.strip() for p in parts):
        if not part:
            continue
        if not (part.isascii() and part.isdigit()) or int(part) > ID_MAX:
            bad = True
        elif int(part) not in ids:
            ids.append(int(part))
    if bad:
        errors["reviewerIds"] = ["Must be a list of user ids."]
    elif not ids:
        errors["reviewerIds"] = ["Select at least one reviewer."]
    elif len(ids) > MAX_REVIEWERS:
        errors["reviewerIds"] = [f"Select at most {MAX_REVIEWERS} reviewers."]
    return ids


def _due_date(raw, errors):
    if raw is None:
        return None
    try:
        return date.fromisoformat(str(raw))
    except ValueError:
        errors["dueDate"] = ["Must be a date as YYYY-MM-DD."]
        return None


def _documents(errors):
    """Supporting documents of a multipart request (optional)."""
    uploads = [f for f in request.files.getlist("documents") if original_name(f.filename)]
    if len(uploads) > MAX_DOCUMENTS:
        errors["documents"] = [f"Attach at most {MAX_DOCUMENTS} documents."]
        return []
    problem = _check_upload_name(uploads) or (_check_files(uploads) if uploads else None)
    if problem:
        errors["documents"] = problem
        return []
    return uploads


def _dump_assignment(assignment, users, artifact=None):
    reviewer, assigner = users.get(assignment.reviewer_id), users.get(assignment.assigned_by)
    row = {
        "id": assignment.id,
        "artifactId": assignment.artifact_id,
        "versionId": assignment.artifact_version_id,
        "version": assignment.artifact_version.version_label,
        "reviewerId": assignment.reviewer_id,
        "reviewerName": user_display_name(reviewer) if reviewer else None,
        "instructions": assignment.instructions,
        "dueDate": _iso(assignment.due_date),
        "assignedBy": assignment.assigned_by,
        "assignedByName": user_display_name(assigner) if assigner else None,
        "assignedAt": _iso(assignment.assigned_at),
        "status": assignment.status,
        "statusLabel": REVIEW_ASSIGNMENT_STATUS_LABELS[assignment.status],
        "documents": [
            {
                "id": f.id,
                "kind": f.kind,
                "kindLabel": REVIEW_FILE_KIND_LABELS[f.kind],
                "file": {"id": f.file.id, "name": f.file.original_name, "type": f.file.extension,
                         "sizeBytes": f.file.size_bytes},
            }
            for f in assignment.files
        ],
    }
    if artifact is not None:
        row["artifact"] = {
            "id": artifact.id,
            "displayId": artifact.display_id,
            "name": artifact.name,
            "capability": artifact.capability.code,
            "capabilityName": artifact.capability.name,
            "status": artifact.status,
            "statusLabel": ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status),
        }
        # False when a newer version has been uploaded since: this review is of an older one.
        row["isCurrentVersion"] = artifact.current_version_id == assignment.artifact_version_id
    return row


def _set_status(artifact, status, comment, user_id):
    if artifact.status != status:
        artifact.status_history.append(
            ArtifactStatusHistory(from_status=artifact.status, to_status=status, comment=comment, changed_by=user_id)
        )
        artifact.status = status


@artifact_reviews_bp.route("/artifacts/<int:artifact_id>/assignments", methods=["POST"])
@jwt_required()
@require_evidence_permission("assign_review")
def assign_review(project_id, artifact_id):
    """
    JSON, or multipart/form-data when documents are attached:
      reviewerIds       one or more user ids (required); see GET /artifact-reviewers
      versionId         optional: the version shown on the screen. Must be the current version
                        (409 when a newer one was uploaded meanwhile)
      instructions      review instructions (up to 5000 characters)
      dueDate           YYYY-MM-DD (optional)
      documents         supporting documents (multipart only, optional, up to 10 files)
    A reviewer who already has an open or submitted assignment for this version is refused
    (409). A cancelled one is assigned again. Returns { assignments, artifact }, 201.
    """
    # Locked, so that a new version cannot be uploaded while the review is being assigned.
    artifact = (
        Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).with_for_update().first()
    )
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")

    def refuse(message, status, details=None, code=None):
        db.session.rollback()  # releases the lock
        return _error(message, status, details, code=code)

    if artifact.parent_artifact_id:
        return refuse(NOT_ASSIGNABLE_REASON["AVAILABLE"], 409, code="SUPPORTING_FILE")
    if artifact.status not in ASSIGNABLE:
        reason = NOT_ASSIGNABLE_REASON.get(artifact.status, "This artifact cannot be assigned for review.")
        return refuse(reason, 409, code="NOT_ASSIGNABLE")
    version = artifact.current_version
    if version is None:
        return refuse("This artifact has no file to review yet.", 409, code="NO_VERSION")

    data, errors = _request_data(), {}
    reviewer_ids = _reviewer_ids(data.get("reviewerIds"), errors)
    instructions = _field(data, "instructions")
    if instructions is not None and (not isinstance(instructions, str) or len(instructions) > INSTRUCTIONS_MAX):
        errors["instructions"] = [f"Must be text of {INSTRUCTIONS_MAX} characters or fewer."]
    due = _due_date(_field(data, "dueDate"), errors)
    documents = _documents(errors) if not request.is_json else []

    shown = _field(data, "versionId")
    if shown is not None and str(shown) != str(version.id):
        return refuse(
            f"A newer version ({version.version_label}) has been uploaded. Reviews are assigned for the current version.",
            409,
            {"currentVersionId": version.id},
            code="NOT_CURRENT_VERSION",
        )

    allowed = _reviewers(project_id)
    not_allowed = [uid for uid in reviewer_ids if uid not in allowed]
    if not_allowed and "reviewerIds" not in errors:
        errors["reviewerIds"] = [f"Not a reviewer in this project: {', '.join(map(str, not_allowed))}."]
    if errors:
        return refuse("Invalid assignment", 400, errors)

    existing = {
        a.reviewer_id: a
        for a in ArtifactReviewAssignment.query.filter(
            ArtifactReviewAssignment.artifact_version_id == version.id,
            ArtifactReviewAssignment.reviewer_id.in_(reviewer_ids),
        )
    }
    taken = [uid for uid, a in existing.items() if a.status != "CANCELLED"]
    if taken:
        names = _users(taken)
        return refuse(
            "Already assigned to review this version: "
            + ", ".join(user_display_name(names[uid]) for uid in taken if uid in names)
            + ".",
            409,
            {"reviewerIds": taken},
            code="ALREADY_ASSIGNED",
        )

    user_id = _current_user_id()

    def build(stored_keys):
        files = [_store(upload, project_id, user_id, stored_keys) for upload in documents]
        assignments = []
        for uid in reviewer_ids:
            assignment = existing.get(uid)
            if assignment is None:
                assignment = ArtifactReviewAssignment(artifact_id=artifact.id, artifact_version=version, reviewer_id=uid)
                db.session.add(assignment)
            else:
                # Cancelled before: assigned again, with the new instructions and documents.
                assignment.files.clear()
                assignment.assigned_at = db.func.now()
            # A reviewer who already saved a draft carries on from it.
            has_draft = assignment.id and ArtifactReview.query.filter_by(assignment_id=assignment.id, status="DRAFT").first()
            assignment.status = "IN_PROGRESS" if has_draft else "ASSIGNED"
            assignment.instructions = instructions
            assignment.due_date = due
            assignment.assigned_by = user_id
            for file in files:
                assignment.files.append(ArtifactReviewFile(file=file, kind="SUPPORTING", added_by=user_id))
            assignments.append(assignment)
        _set_status(artifact, "IN_REVIEW", f"Review assigned for {version.version_label}", user_id)
        db.session.flush()
        return assignments

    try:
        assignments = _save(build)
    except _Invalid as err:
        return _error("Invalid assignment", 400, {"documents": err.errors.get("file", [])})
    except Exception:
        logging.exception("Assigning a review failed (artifact %s)", artifact_id)
        return _error("The review could not be assigned. Please try again.", 500)

    logging.info(
        "Review of artifact %s %s assigned to users %s by user %s",
        artifact.id, version.version_label, reviewer_ids, user_id,
    )
    for a in assignments:
        db.session.refresh(a)
    users = _users({a.reviewer_id for a in assignments} | {user_id})
    return jsonify({
        "assignments": [_dump_assignment(a, users) for a in assignments],
        "artifact": _details(artifact),
    }), 201


# ── Cancel ──────────────────────────────────────────────────────────────
@artifact_reviews_bp.route("/artifacts/<int:artifact_id>/assignments/<int:assignment_id>/cancel", methods=["POST"])
@jwt_required()
@require_evidence_permission("assign_review")
def cancel_assignment(project_id, artifact_id, assignment_id):
    """Cancel an assignment that is not submitted yet (409 otherwise). A saved draft review
    stays as it is. When an assignment of the current version is cancelled and no review of
    it is left (assigned, in progress or submitted), the artifact goes back from In Review
    to Generated. Cancelling a review of an older version does not change the status."""
    artifact = (
        Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).with_for_update().first()
    )
    assignment = (
        ArtifactReviewAssignment.query.filter_by(id=assignment_id, artifact_id=artifact.id).first() if artifact else None
    )
    if assignment is None:
        db.session.rollback()
        return _error("Assignment not found", 404, code="ASSIGNMENT_NOT_FOUND")
    if assignment.status not in OPEN:
        db.session.rollback()
        label = REVIEW_ASSIGNMENT_STATUS_LABELS[assignment.status]
        return _error(f"A {label.lower()} assignment cannot be cancelled.", 409, code="NOT_CANCELLABLE")

    user_id = _current_user_id()
    assignment.status = "CANCELLED"
    db.session.flush()
    remaining = ArtifactReviewAssignment.query.filter(
        ArtifactReviewAssignment.artifact_version_id == artifact.current_version_id,
        ArtifactReviewAssignment.status != "CANCELLED",
    ).count()
    current = assignment.artifact_version_id == artifact.current_version_id
    if current and artifact.status == "IN_REVIEW" and remaining == 0:
        _set_status(artifact, "GENERATED", "All review assignments cancelled", user_id)
    db.session.commit()

    logging.info("Review assignment %s of artifact %s cancelled by user %s", assignment.id, artifact.id, user_id)
    users = _users({assignment.reviewer_id, assignment.assigned_by})
    return jsonify({"assignment": _dump_assignment(assignment, users), "artifact": _details(artifact)}), 200


# ── My assignments ──────────────────────────────────────────────────────
@artifact_reviews_bp.route("/my-review-assignments", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def my_assignments(project_id):
    """
    The signed-in user's review assignments in this project.
      status   ASSIGNED, IN_PROGRESS, SUBMITTED or CANCELLED; repeat or "A,B" for several.
               Default: all but CANCELLED
    Open ones first (earliest due date first, no due date last), then submitted, newest first.
    """
    raw = [s.strip() for value in request.args.getlist("status") for s in value.split(",") if s.strip()]
    wrong = [s for s in raw if s not in REVIEW_ASSIGNMENT_STATUS_LABELS]
    if wrong:
        return _error(
            "Invalid query parameters", 400, {"status": [f"Must be one of: {', '.join(REVIEW_ASSIGNMENT_STATUS_LABELS)}."]}
        )
    statuses = raw or [s for s in REVIEW_ASSIGNMENT_STATUS_LABELS if s != "CANCELLED"]

    rows = (
        ArtifactReviewAssignment.query.join(Artifact, Artifact.id == ArtifactReviewAssignment.artifact_id)
        .options(
            joinedload(ArtifactReviewAssignment.artifact).joinedload(Artifact.capability),
            joinedload(ArtifactReviewAssignment.artifact_version),
            selectinload(ArtifactReviewAssignment.files).joinedload(ArtifactReviewFile.file),
        )
        .filter(
            Artifact.project_id == project_id,
            Artifact.deleted_at.is_(None),
            ArtifactReviewAssignment.reviewer_id == _current_user_id(),
            ArtifactReviewAssignment.status.in_(statuses),
        )
        .all()
    )

    def order(a):
        is_open = a.status in OPEN
        due = a.due_date.toordinal() if a.due_date else 10**9
        return (0, due, a.assigned_at.timestamp()) if is_open else (1, -a.assigned_at.timestamp(), 0)

    rows.sort(key=order)
    users = _users({a.reviewer_id for a in rows} | {a.assigned_by for a in rows})
    return jsonify({"data": [_dump_assignment(a, users, a.artifact) for a in rows]}), 200


# ── Review documents ────────────────────────────────────────────────────
@artifact_reviews_bp.route("/artifacts/<int:artifact_id>/review-files/<int:file_id>/download", methods=["GET"])
@jwt_required()
@require_evidence_permission("view_reviews")
def download_review_file(project_id, artifact_id, file_id):
    """A supporting document of an assignment, or an attachment of a submitted review, of this
    artifact. file_id is the file's id (documents[].file.id). A draft's files are served to
    its own reviewer only."""
    artifact = Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).first()
    row = None
    if artifact is not None:
        row = (
            ArtifactReviewFile.query.outerjoin(
                ArtifactReviewAssignment, ArtifactReviewAssignment.id == ArtifactReviewFile.assignment_id
            )
            .outerjoin(ArtifactReview, ArtifactReview.id == ArtifactReviewFile.review_id)
            .filter(
                ArtifactReviewFile.file_id == file_id,
                db.or_(
                    ArtifactReviewAssignment.artifact_id == artifact.id,
                    db.and_(
                        ArtifactReview.artifact_id == artifact.id,
                        db.or_(ArtifactReview.status == "SUBMITTED", ArtifactReview.reviewer_id == _current_user_id()),
                    ),
                ),
            )
            .first()
        )
    if row is None:
        return _error("File not found", 404, code="FILE_NOT_FOUND")

    stored = row.file
    if stored.upload_status != "AVAILABLE":
        return _error("The file is not available", 404, code="FILE_NOT_AVAILABLE")
    if stored.storage_provider != STORAGE_PROVIDER:
        return _error("Downloads from remote storage are not supported yet", 501)
    path = resolve_stored_file(stored.storage_key)
    if not path:
        logging.error("Stored review file %s missing (artifact %s)", stored.id, artifact_id)
        return _error("The file is not available", 404, code="FILE_NOT_AVAILABLE")
    return send_file(
        path,
        mimetype=stored.mime_type or "application/octet-stream",
        as_attachment=True,
        download_name=stored.original_name,
    )
