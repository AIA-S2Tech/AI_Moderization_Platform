# The project lead's review outcome (S3-54). All routes need a valid access token.
#
#   POST /api/projects/:projectId/artifacts/:id/dispositions   record the outcome for the current version
#   GET  /api/projects/:projectId/artifacts/:id/dispositions   history, and the reviewers' recommendations
#
# Artifact design p3, p5, p6:
#   - The project lead records the overall outcome: Accept / Revision required / Escalate, with
#     a summary of how the reviewers' findings were resolved (required unless Accept) and any
#     follow-up. It is for the exact current version.
#   - Reviewer recommendations are recorded separately and never decide it: there is no
#     automatic acceptance.
#   - History is kept: every decision is a new row and cannot be changed.
#   - The database moves the artifact (Accept → Reviewed, Revision Required, Escalated) and
#     writes the status history.
# It can be recorded while the artifact is In Review, or Escalated, once at least one review of
# the current version has been submitted. An escalation blocks acceptance until a new decision
# resolves it: that decision always needs a summary of how the issue was settled, Accept too
# (S3-61, option A).

import logging

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from extensions import db
from app.repositories.artifact_details import _names
from app.repositories.artifact_review_routes import OPEN
from app.repositories.artifact_upload_routes import _details
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import _current_user_id
from app.repositories.models import Artifact, ArtifactDisposition, ArtifactReview, ArtifactReviewAssignment
from app.repositories.status_maps import (
    ARTIFACT_STATUS_LABELS,
    DISPOSITION_LABELS,
    REVIEW_ASSIGNMENT_STATUS_LABELS,
    REVIEW_RECOMMENDATION_LABELS,
)

artifact_dispositions_bp = Blueprint("artifact_dispositions", __name__)

TEXT_MAX = 5000
DECIDABLE = ("IN_REVIEW", "ESCALATED")   # statuses an outcome can be recorded in


def _iso(value):
    return value.isoformat() if value else None


def _text(data, name, errors):
    value = data.get(name)
    if value is None:
        return None
    if not isinstance(value, str):
        errors[name] = ["Must be text."]
        return None
    value = value.replace("\x00", "").strip()
    if len(value) > TEXT_MAX:
        errors[name] = [f"Must be {TEXT_MAX} characters or fewer."]
    return value or None


def _dump(d, names, artifact):
    return {
        "id": d.id,
        "versionId": d.artifact_version_id,
        "version": d.artifact_version.version_label,
        "isCurrentVersion": d.artifact_version_id == artifact.current_version_id,
        "outcome": d.outcome,
        "outcomeLabel": DISPOSITION_LABELS[d.outcome],
        "summary": d.summary,
        "followUp": d.follow_up,
        "decidedBy": d.decided_by,
        "decidedByName": names.get(d.decided_by),
        "decidedAt": _iso(d.decided_at),
    }


def _current_reviews(artifact):
    """Submitted recommendations on the current version, and who has not submitted yet."""
    version = artifact.current_version
    reviews = (
        ArtifactReview.query.filter_by(artifact_version_id=version.id, status="SUBMITTED")
        .order_by(ArtifactReview.submitted_at, ArtifactReview.id)
        .all()
    )
    pending = (
        ArtifactReviewAssignment.query.filter(
            ArtifactReviewAssignment.artifact_version_id == version.id,
            ArtifactReviewAssignment.status.in_(OPEN),
        )
        .order_by(ArtifactReviewAssignment.id)
        .all()
    )
    names = _names([r.reviewer_id for r in reviews] + [a.reviewer_id for a in pending])
    return {
        "versionId": version.id,
        "version": version.version_label,
        "reviews": [
            {
                "id": r.id,
                "reviewerId": r.reviewer_id,
                "reviewerName": names.get(r.reviewer_id),
                "recommendation": r.decision,
                "recommendationLabel": REVIEW_RECOMMENDATION_LABELS[r.decision],
                "comments": r.comments,
                "submittedAt": _iso(r.submitted_at),
            }
            for r in reviews
        ],
        # Assigned but not submitted yet: shown so the lead knows before deciding.
        "pendingReviewers": [
            {
                "assignmentId": a.id,
                "reviewerId": a.reviewer_id,
                "reviewerName": names.get(a.reviewer_id),
                "status": a.status,
                "statusLabel": REVIEW_ASSIGNMENT_STATUS_LABELS[a.status],
            }
            for a in pending
        ],
    }


@artifact_dispositions_bp.route("/artifacts/<int:artifact_id>/dispositions", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_dispositions(project_id, artifact_id):
    """
    { data, currentVersion, canRecord }
      data            the lead's decisions, newest first (all versions)
      currentVersion  { versionId, version, reviews (submitted recommendations, side by side),
                        pendingReviewers }. null for client viewers, or without a version
      canRecord       true when the signed-in user can record an outcome now
    """
    artifact = Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).first()
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")
    rows = (
        ArtifactDisposition.query.filter_by(artifact_id=artifact.id)
        .order_by(ArtifactDisposition.decided_at.desc(), ArtifactDisposition.id.desc())
        .all()
    )
    names = _names([d.decided_by for d in rows])
    current = None
    if artifact.current_version is not None and has_permission(project_id, "view_reviews"):
        current = _current_reviews(artifact)
    can_record = (
        has_permission(project_id, "record_disposition")
        and artifact.status in DECIDABLE
        and not artifact.parent_artifact_id
        and bool(current and current["reviews"])
    )
    return jsonify({
        "data": [_dump(d, names, artifact) for d in rows],
        "currentVersion": current,
        "canRecord": can_record,
    }), 200


@artifact_dispositions_bp.route("/artifacts/<int:artifact_id>/dispositions", methods=["POST"])
@jwt_required()
@require_evidence_permission("record_disposition")
def record_disposition(project_id, artifact_id):
    """
    JSON:
      outcome    ACCEPTED (Accept), REVISION_REQUIRED or ESCALATED (required)
      summary    how the reviewers' findings were resolved; required unless ACCEPTED, and always
                 when the artifact is Escalated (how the escalation was settled) (up to 5000)
      followUp   required follow-up work (optional, up to 5000)
      versionId  optional: the version shown on the screen. Must be the current version
    Returns { disposition, artifact }, 201. The artifact status follows the outcome.
    """
    # Locked, so that a new version or another decision cannot come in between.
    artifact = (
        Artifact.query.filter_by(id=artifact_id, project_id=project_id, deleted_at=None).with_for_update().first()
    )
    if artifact is None:
        return _error("Artifact not found", 404, code="ARTIFACT_NOT_FOUND")

    def refuse(message, status, details=None, code=None):
        db.session.rollback()  # releases the lock
        return _error(message, status, details, code=code)

    if artifact.parent_artifact_id:
        return refuse("Supporting files are reviewed as part of the artifact they support.", 409, code="SUPPORTING_FILE")
    version = artifact.current_version
    if version is None:
        return refuse("This artifact has no file to review yet.", 409, code="NO_VERSION")
    if artifact.status not in DECIDABLE:
        label = ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status)
        return refuse(
            f"A review outcome can be recorded while the artifact is In Review or Escalated. This artifact is {label}.",
            409,
            code="NOT_IN_REVIEW",
        )

    data = request.get_json(silent=True) if request.is_json else None
    data = data if isinstance(data, dict) else {}
    errors = {}
    outcome = data.get("outcome")
    outcome = outcome.strip() if isinstance(outcome, str) else None  # a list or number is not an outcome
    if outcome not in DISPOSITION_LABELS:
        errors["outcome"] = [f"Must be one of: {', '.join(DISPOSITION_LABELS)}."]
    summary = _text(data, "summary", errors)
    follow_up = _text(data, "followUp", errors)
    if outcome in DISPOSITION_LABELS and not summary and "summary" not in errors:
        if artifact.status == "ESCALATED":
            # An escalation is resolved only by a decision that says how it was settled.
            errors["summary"] = ["This artifact is escalated. Enter how the escalation was resolved."]
        elif outcome != "ACCEPTED":
            errors["summary"] = ["Enter a summary of how the review findings were resolved."]

    shown = data.get("versionId")
    if shown not in (None, "") and str(shown) != str(version.id):
        return refuse(
            f"A newer version ({version.version_label}) has been uploaded. The outcome is recorded for the current version.",
            409,
            {"currentVersionId": version.id},
            code="NOT_CURRENT_VERSION",
        )
    if errors:
        return refuse("Invalid review outcome", 400, errors)

    submitted = ArtifactReview.query.filter_by(artifact_version_id=version.id, status="SUBMITTED").count()
    if submitted == 0:
        return refuse(
            f"No review of {version.version_label} has been submitted yet. Record the outcome after the reviews.",
            409,
            code="NO_SUBMITTED_REVIEWS",
        )

    user_id = _current_user_id()
    disposition = ArtifactDisposition(
        artifact_id=artifact.id,
        artifact_version_id=version.id,
        outcome=outcome,
        summary=summary,
        follow_up=follow_up,
        decided_by=user_id,
    )
    try:
        db.session.add(disposition)
        db.session.commit()  # the database moves the artifact status and writes its history
    except Exception:
        db.session.rollback()
        logging.exception("Recording the review outcome failed (artifact %s)", artifact_id)
        return _error("The review outcome could not be recorded. Please try again.", 500)

    logging.info("Artifact %s %s: outcome %s recorded by user %s", artifact.id, version.version_label, outcome, user_id)
    names = _names([user_id])
    return jsonify({"disposition": _dump(disposition, names, artifact), "artifact": _details(artifact)}), 201
