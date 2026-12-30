# Performing a review (S3-52 review materials, S3-53 draft / submit). All routes need a valid
# access token.
#
#   GET  /api/projects/:projectId/review-assignments/:assignmentId                review screen
#   PUT  /api/projects/:projectId/review-assignments/:assignmentId/review         save a draft
#   POST /api/projects/:projectId/review-assignments/:assignmentId/review/submit  submit the review
#
# Artifact design p3-p4:
#   - S3-52: the review materials are linked automatically and are read-only: the assigned
#     (locked) version, the version it was revised from, the supporting outputs, the exact
#     execution inputs of its run (review packet) and the evidence references. The
#     assignment's supporting documents come with the assignment.
#   - S3-53: the reviewer records comments, optional attachments (review notes, a scorecard)
#     and a recommendation: Revision required / Accept / Escalate. A draft can be saved and
#     changed; a submitted review is final. Each reviewer submits independently. Nothing here
#     changes the artifact, its files or the evidence, and the recommendation never changes
#     the artifact status: the project lead decides (S3-54).
#   - The database keeps the assignment status in step (In progress once a draft is saved,
#     Submitted on submit).
#
# Who: only the assigned reviewer saves and submits. The project lead ("assign_review") can
# open the review screen read-only and sees the review once it is submitted; a draft is
# private to its reviewer. Client viewers have no access ("view_reviews").

import logging

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from extensions import db
from app.repositories.artifact_details import _file, _parent, _run_ids, _supporting_files, _traceability
from app.repositories.artifact_review_routes import OPEN, _dump_assignment, _users
from app.repositories.artifact_routes import _type_labels
from app.repositories.artifact_upload_routes import _Invalid, _check_upload_name, _save, _store
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import _check_files, _current_user_id
from app.repositories.models import (
    Artifact,
    ArtifactReview,
    ArtifactReviewAssignment,
    ArtifactReviewFile,
    ArtifactVersion,
)
from app.repositories.status_maps import (
    ARTIFACT_VERSION_ORIGIN_LABELS,
    REVIEW_FILE_KIND_LABELS,
    REVIEW_RECOMMENDATION_LABELS,
    REVIEW_STATUS_LABELS,
)
from app.repositories.storage import original_name

artifact_reviewing_bp = Blueprint("artifact_reviewing", __name__)

COMMENTS_MAX = 20000
MAX_REVIEW_FILES = 10
MAX_MINUTES = 100000
ID_MAX = 2**63 - 1
# Revision required / Accept / Escalate (REJECTED is only on old rows).
RECOMMENDATIONS = ("CHANGES_REQUESTED", "APPROVED", "ESCALATE")
# Review files sent with a request: form field → kind.
FILE_FIELDS = (("attachments", "ATTACHMENT"), ("scorecard", "SCORECARD"))


def _iso(value):
    return value.isoformat() if value else None


def _load(project_id, assignment_id, lock=False):
    query = ArtifactReviewAssignment.query.join(Artifact, Artifact.id == ArtifactReviewAssignment.artifact_id).filter(
        ArtifactReviewAssignment.id == assignment_id,
        Artifact.project_id == project_id,
        Artifact.deleted_at.is_(None),
    )
    if lock:
        query = query.with_for_update(of=ArtifactReviewAssignment)
    return query.first()


def _review(assignment):
    """The review that answers the assignment (draft or submitted), or None."""
    return (
        ArtifactReview.query.filter_by(assignment_id=assignment.id)
        .order_by(ArtifactReview.id.desc())
        .first()
    )


def _review_file_url(project_id, artifact_id, file_id):
    return f"/api/projects/{project_id}/artifacts/{artifact_id}/review-files/{file_id}/download"


def _dump_review(project_id, review):
    return {
        "id": review.id,
        "status": review.status,
        "statusLabel": REVIEW_STATUS_LABELS[review.status],
        "versionId": review.artifact_version_id,
        "recommendation": review.decision,
        "recommendationLabel": REVIEW_RECOMMENDATION_LABELS[review.decision] if review.decision else None,
        "comments": review.comments,
        "timeSpentMinutes": review.time_spent_minutes,
        "savedAt": _iso(review.reviewed_at),
        "submittedAt": _iso(review.submitted_at) if review.status == "SUBMITTED" else None,
        "files": [
            {
                "id": f.id,
                "kind": f.kind,
                "kindLabel": REVIEW_FILE_KIND_LABELS[f.kind],
                "file": _file(f.file),
                "downloadUrl": _review_file_url(project_id, review.artifact_id, f.file_id),
            }
            for f in sorted(review.files, key=lambda f: f.id)
        ],
    }


def _dump(project_id, assignment):
    users = _users({assignment.reviewer_id, assignment.assigned_by})
    row = _dump_assignment(assignment, users, assignment.artifact)
    for doc in row["documents"]:
        doc["downloadUrl"] = _review_file_url(project_id, assignment.artifact_id, doc["file"]["id"])
    return row


# ── S3-52: review materials ─────────────────────────────────────────────
def _materials(project_id, assignment):
    """Read-only links to everything the reviewer needs for the locked version."""
    artifact, version = assignment.artifact, assignment.artifact_version
    base = f"/api/projects/{project_id}"
    versions = ArtifactVersion.query.filter_by(artifact_id=artifact.id).all()
    trace = _traceability(artifact, _run_ids(artifact, versions), version)

    parent = _parent(version)
    if parent:
        parent["downloadUrl"] = f"{base}/artifacts/{parent['artifactId']}/download?versionId={parent['versionId']}"
    supporting = _supporting_files(artifact, _type_labels())
    for row in supporting:
        row["downloadUrl"] = f"{base}/artifacts/{row['id']}/download" if row["file"] else None
    run = trace["run"]
    return {
        "readOnly": True,
        "version": {
            "id": version.id,
            "version": version.version_label,
            "isCurrent": version.id == artifact.current_version_id,
            "origin": version.origin,
            "originLabel": ARTIFACT_VERSION_ORIGIN_LABELS[version.origin],
            "changeSummary": version.change_summary,
            "file": _file(version.file),
            "downloadUrl": f"{base}/artifacts/{artifact.id}/download?versionId={version.id}",
        },
        "parentVersion": parent,
        "supportingOutputs": supporting,
        "executionInputs": {
            "run": run,
            "prompt": trace["prompt"],
            "evidenceBaseline": trace["evidenceBaseline"],
            # The exact inputs of the run: what was supplied, excluded and failed.
            "reviewPacketUrl": f"{base}/runs/{run['id']}/review-packet" if run and run["inputsRecorded"] else None,
        },
        "evidence": {
            "source": trace["evidenceSource"],
            "items": [{**e, "url": f"{base}/evidence/{e['id']}"} for e in trace["evidence"]],
        },
        "provenance": {
            "status": trace["provenanceStatus"],
            "label": trace["provenanceLabel"],
            "note": trace["provenanceNote"],
        },
    }


@artifact_reviewing_bp.route("/review-assignments/<int:assignment_id>", methods=["GET"])
@jwt_required()
@require_evidence_permission("view_reviews")
def review_screen(project_id, assignment_id):
    """
    { assignment, materials, review, canEdit }
      assignment  as in my-review-assignments (documents have a downloadUrl)
      materials   read-only links: version, parentVersion, supportingOutputs,
                  executionInputs (run, prompt, baseline, reviewPacketUrl), evidence, provenance
      review      the reviewer's draft or submitted review, or null. The project lead sees it
                  only once it is submitted
      canEdit     true for the assigned reviewer while the review can still be saved
    """
    assignment = _load(project_id, assignment_id)
    if assignment is None:
        return _error("Assignment not found", 404, code="ASSIGNMENT_NOT_FOUND")
    mine = assignment.reviewer_id == _current_user_id()
    if not mine and not has_permission(project_id, "assign_review"):
        return _error("This review is assigned to someone else.", 403, code="NOT_YOUR_ASSIGNMENT")

    review = _review(assignment)
    if review is not None and not mine and review.status != "SUBMITTED":
        review = None  # a draft is private to its reviewer
    can_edit = mine and assignment.status in OPEN and (review is None or review.status == "DRAFT")
    return jsonify({
        "assignment": _dump(project_id, assignment),
        "materials": _materials(project_id, assignment),
        "review": _dump_review(project_id, review) if review else None,
        "canEdit": can_edit,
    }), 200


# ── S3-53: draft and submit ─────────────────────────────────────────────
def _request_data():
    if request.is_json:
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}
    data = {key: request.form.get(key) for key in request.form}
    if "removeFileIds" in request.form:
        data["removeFileIds"] = request.form.getlist("removeFileIds")
    return data


def _ids(raw, errors, field):
    if raw in (None, ""):
        return []
    values = raw if isinstance(raw, list) else [raw]
    ids, bad = [], False
    for value in values:
        if isinstance(value, bool) or not isinstance(value, (str, int)):
            bad = True
            continue
        for part in str(value).split(","):
            part = part.strip()
            if not part:
                continue
            if not (part.isascii() and part.isdigit()) or int(part) > ID_MAX:
                bad = True
            elif int(part) not in ids:
                ids.append(int(part))
    if bad:
        errors[field] = ["Must be a list of ids."]
    return ids


def _changes(data, errors):
    """The fields that were sent, as review columns. A field left out keeps its value;
    an empty one clears it."""
    changes = {}
    if "comments" in data:
        value = data["comments"]
        if value is not None and not isinstance(value, str):
            errors["comments"] = ["Must be text."]
        else:
            value = (value or "").replace("\x00", "").strip() or None
            if value and len(value) > COMMENTS_MAX:
                errors["comments"] = [f"Must be {COMMENTS_MAX} characters or fewer."]
            changes["comments"] = value
    if "recommendation" in data:
        value = data["recommendation"]
        value = value.strip() if isinstance(value, str) else value
        if value in (None, ""):
            changes["decision"] = None
        elif value not in RECOMMENDATIONS:
            errors["recommendation"] = [f"Must be one of: {', '.join(RECOMMENDATIONS)}."]
        else:
            changes["decision"] = value
    if "timeSpentMinutes" in data:
        value = data["timeSpentMinutes"]
        text = str(value).strip() if value is not None else ""
        if text == "":
            changes["time_spent_minutes"] = None
        elif isinstance(value, bool) or not (text.isascii() and text.isdigit()) or int(text) > MAX_MINUTES:
            errors["timeSpentMinutes"] = [f"Must be a whole number of minutes, up to {MAX_MINUTES}."]
        else:
            changes["time_spent_minutes"] = int(text)
    return changes


def _new_files(errors):
    """[(upload, kind)] from a multipart request: attachments (review notes) and scorecard."""
    if request.is_json:
        return []
    files = []
    for field, kind in FILE_FIELDS:
        uploads = [f for f in request.files.getlist(field) if original_name(f.filename)]
        if not uploads:
            continue
        problem = _check_upload_name(uploads) or _check_files(uploads)
        if problem:
            errors[field] = problem
        else:
            files.extend((upload, kind) for upload in uploads)
    return files


def _record(project_id, assignment_id, submit):
    assignment = _load(project_id, assignment_id, lock=True)  # one save at a time

    def refuse(message, status, details=None, code=None):
        db.session.rollback()  # releases the lock
        return _error(message, status, details, code=code)

    if assignment is None:
        return refuse("Assignment not found", 404, code="ASSIGNMENT_NOT_FOUND")
    user_id = _current_user_id()
    if assignment.reviewer_id != user_id:
        return refuse("Only the assigned reviewer can record this review.", 403, code="NOT_YOUR_ASSIGNMENT")
    if assignment.status == "CANCELLED":
        return refuse("This review assignment was cancelled.", 409, code="ASSIGNMENT_CANCELLED")
    review = _review(assignment)
    if assignment.status == "SUBMITTED" or (review is not None and review.status == "SUBMITTED"):
        return refuse("This review has already been submitted and cannot be changed.", 409, code="ALREADY_SUBMITTED")

    errors = {}
    data = _request_data()
    changes = _changes(data, errors)
    remove_ids = _ids(data.get("removeFileIds"), errors, "removeFileIds")
    uploads = _new_files(errors)

    existing = {f.id for f in review.files} if review else set()
    unknown = [i for i in remove_ids if i not in existing]
    if unknown and "removeFileIds" not in errors:
        errors["removeFileIds"] = [f"Not a file of this review: {', '.join(map(str, unknown))}."]
    if len(existing - set(remove_ids)) + len(uploads) > MAX_REVIEW_FILES:
        errors["attachments"] = [f"A review can have at most {MAX_REVIEW_FILES} files."]

    if submit:
        decision = changes["decision"] if "decision" in changes else (review.decision if review else None)
        comments = changes["comments"] if "comments" in changes else (review.comments if review else None)
        if decision is None and "recommendation" not in errors:
            errors["recommendation"] = ["Select a recommendation."]
        elif decision in ("CHANGES_REQUESTED", "ESCALATE") and not comments and "comments" not in errors:
            errors["comments"] = ["Enter your findings for Revision required or Escalate."]
    if errors:
        return refuse("Invalid review", 400, errors)

    def build(stored_keys):
        nonlocal review
        if review is None:
            review = ArtifactReview(
                artifact_id=assignment.artifact_id,
                artifact_version_id=assignment.artifact_version_id,  # the locked version
                reviewer_id=user_id,
                assignment_id=assignment.id,
                review_stage="PROFESSIONAL_REVIEW",
                status="DRAFT",
            )
            db.session.add(review)
        for column, value in changes.items():
            setattr(review, column, value)
        for row in [f for f in review.files if f.id in remove_ids]:
            review.files.remove(row)
        for upload, kind in uploads:
            stored = _store(upload, project_id, user_id, stored_keys)
            review.files.append(ArtifactReviewFile(file=stored, kind=kind, added_by=user_id))
        review.reviewed_at = db.func.now()
        if submit:
            review.status = "SUBMITTED"
            review.submitted_at = db.func.now()
        db.session.flush()
        return review

    try:
        review = _save(build)
    except _Invalid as err:
        return _error("Invalid review", 400, {"attachments": err.errors.get("file", [])})
    except Exception:
        logging.exception("Saving review failed (assignment %s)", assignment_id)
        return _error("The review could not be saved. Please try again.", 500)

    logging.info(
        "Review %s %s by user %s (assignment %s)", review.id, "submitted" if submit else "saved", user_id, assignment.id
    )
    # The database trigger updated the assignment status.
    db.session.refresh(assignment)
    db.session.refresh(review)
    return jsonify({
        "assignment": _dump(project_id, assignment),
        "review": _dump_review(project_id, review),
    }), (201 if submit else 200)


@artifact_reviewing_bp.route("/review-assignments/<int:assignment_id>/review", methods=["PUT"])
@jwt_required()
@require_evidence_permission("view_reviews")
def save_draft(project_id, assignment_id):
    """
    Save the review as a draft. JSON, or multipart/form-data when files are attached:
      comments          findings (up to 20000 characters)
      recommendation    CHANGES_REQUESTED (Revision required), APPROVED (Accept) or ESCALATE
      timeSpentMinutes  optional, whole minutes
      attachments       review notes / checklist files (multipart, optional)
      scorecard         completed scorecard file (multipart, optional)
      removeFileIds     ids of files of this draft to remove (review.files[].id)
    A field left out keeps its saved value; an empty one clears it. At most 10 files.
    Returns { assignment, review }, 200.
    """
    return _record(project_id, assignment_id, submit=False)


@artifact_reviewing_bp.route("/review-assignments/<int:assignment_id>/review/submit", methods=["POST"])
@jwt_required()
@require_evidence_permission("view_reviews")
def submit_review(project_id, assignment_id):
    """
    Submit the review: the same fields as the draft (applied first). A recommendation is
    required, and comments for Revision required or Escalate. A submitted review cannot be
    changed. The artifact status is not changed: the project lead records the outcome.
    Returns { assignment, review }, 201.
    """
    return _record(project_id, assignment_id, submit=True)
