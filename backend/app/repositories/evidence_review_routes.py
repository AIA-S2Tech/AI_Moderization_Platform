# Evidence intake review APIs (S3-16). All routes need a valid access token.
#
#   POST /api/projects/:projectId/evidence/:id/reviews    record a decision on one version
#   POST /api/projects/:projectId/evidence/reviews        the same decision on several items (bulk)
#   GET  /api/projects/:projectId/evidence/:id/reviews    decisions on every version of the item
#
# Approval means suitable and authorized for use - not that the content is accurate.
#   - Reviews are insert-only. A database trigger moves the evidence item to the new status.
#   - Each version needs its own approval. Approving a version marks the older versions of
#     the item Superseded; until then they keep their status.
#   - Excluded files stay in the manifest but are blocked from use.
#   - Only the project lead can approve evidence they uploaded themselves (S3-18).
# Who may review: evidence_permissions.py.

import logging
import uuid
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from marshmallow import ValidationError
from sqlalchemy.orm import joinedload

from extensions import db
from app.projects.schemas import user_display_name
from app.repositories.evidence_errors import REASON_REQUIRED, block_response, error_response as _error
from app.repositories.evidence_permissions import can_approve_own_uploads, require_evidence_permission
from app.repositories.evidence_routes import _active_evidence, _current_user_id
from app.repositories.evidence_rules import not_approvable_reason, not_reviewable_reason
from app.repositories.evidence_versions import display_ids, item_versions, lock_items
from app.repositories.models import EvidenceIntakeReview, EvidenceItem, EvidencePackageFile
from app.repositories.schemas import BulkIntakeReviewSchema, IntakeReviewSchema
from app.repositories.status_maps import EVIDENCE_STATUS_LABELS, INTAKE_CHECKLIST, INTAKE_DECISION_LABELS

evidence_reviews_bp = Blueprint("evidence_reviews", __name__)

review_schema = IntakeReviewSchema()
bulk_review_schema = BulkIntakeReviewSchema()


class _Refused(Exception):
    """The review cannot be saved; `response` is what the API returns."""

    def __init__(self, message, status, details, code=None):
        super().__init__(message)
        self.response = _error(message, status, details, code)


def _dump_review(review):
    evidence = review.evidence
    return {
        "id": review.id,
        "evidenceId": evidence.id,
        "version": evidence.version_label,
        "decision": review.decision,
        "decisionLabel": INTAKE_DECISION_LABELS[review.decision],
        "checklist": review.checklist,
        "limitations": review.limitations,
        "reason": review.reason,
        "reviewerId": review.reviewer_id,
        "reviewerName": user_display_name(review.reviewer),
        "reviewedAt": review.reviewed_at.isoformat(),
        "bulkBatchId": str(review.bulk_batch_id) if review.bulk_batch_id else None,
    }


def _excluded_files(versions):
    """The files of these versions that may not be used now: newest version first, then by path.
    Only the current list is stored, not the list at the time of each decision."""
    files = EvidencePackageFile.query.filter(
        EvidencePackageFile.evidence_item_id.in_([v.id for v in versions]), EvidencePackageFile.is_excluded.is_(True)
    ).order_by(EvidencePackageFile.evidence_item_id.desc(), EvidencePackageFile.path)
    labels = {v.id: v.version_label for v in versions}
    return [
        {
            "evidenceId": file.evidence_item_id,
            "version": labels[file.evidence_item_id],
            "fileId": file.id,
            "path": file.path,
            "reason": file.exclusion_reason,
        }
        for file in files
    ]


def _dump_result(review, display_id):
    """The saved review with the evidence item's new status."""
    evidence = review.evidence
    return {
        "evidenceId": evidence.id,
        "displayId": display_id,
        "name": evidence.name,
        "version": evidence.version_label,
        "status": evidence.status,
        "statusLabel": EVIDENCE_STATUS_LABELS[evidence.status],
        "review": _dump_review(review),
    }


def _refuse_if_blocked(items, ids, decision):
    """409 naming every item that cannot get this decision."""
    problems = []
    for item in items:
        reason = not_reviewable_reason(item) or (not_approvable_reason(item) if decision == "APPROVED" else None)
        if reason:
            problems.append(f"{ids[item.id]} {reason}.")
    if problems:
        message = problems[0] if len(items) == 1 else "Some items cannot be reviewed. Nothing was saved."
        raise _Refused(message, 409, {"evidence": problems}, code="EVIDENCE_NOT_REVIEWABLE")


def _refuse_own_uploads(project_id, items, ids, user_id):
    """403 when a reviewer approves their own upload. Hold and reject stay possible."""
    own = [f"You uploaded {ids[item.id]}, so you cannot approve it." for item in items if item.uploaded_by == user_id]
    if own and not can_approve_own_uploads(project_id):
        message = own[0] if len(items) == 1 else "You cannot approve evidence you uploaded yourself. Nothing was saved."
        raise _Refused(message, 403, {"evidence": own}, code="SELF_APPROVAL_NOT_ALLOWED")


def _set_excluded_files(items, excluded, user_id):
    """Make `excluded` ([{fileId, reason}]) the complete list of excluded files of these items."""
    reasons = {row["fileId"]: row["reason"] for row in excluded}
    files = EvidencePackageFile.query.filter(
        EvidencePackageFile.evidence_item_id.in_([item.id for item in items]),
        db.or_(EvidencePackageFile.id.in_(reasons), EvidencePackageFile.is_excluded.is_(True)),
    ).all()
    unknown = sorted(set(reasons) - {file.id for file in files})
    if unknown:
        text = ", ".join(map(str, unknown))
        raise _Refused("Invalid review", 400, {"excludedFiles": [f"Not a file of the selected evidence: {text}."]})

    now = datetime.now(timezone.utc)
    for file in files:
        reason = reasons.get(file.id)
        file.is_excluded = reason is not None
        file.exclusion_reason = reason
        file.excluded_by = user_id if reason else None
        file.excluded_at = now if reason else None
    db.session.flush()


def _refuse_if_nothing_left(items, ids):
    """A package is approved only when at least one readable file is not excluded."""
    # NOT_STARTED: uploaded before S3-10, so there is no file list to check.
    packages = [item for item in items if item.file.extension == "zip" and item.ingestion_status != "NOT_STARTED"]
    rows = (
        db.session.query(EvidencePackageFile.evidence_item_id)
        .filter(
            EvidencePackageFile.evidence_item_id.in_([item.id for item in packages]),
            EvidencePackageFile.extraction_status == "EXTRACTED",
            EvidencePackageFile.is_excluded.is_(False),
        )
        .distinct()
    )
    usable = {row.evidence_item_id for row in rows}
    empty = [f"{ids[item.id]} has no file left to use. Reject it instead." for item in packages if item.id not in usable]
    if empty:
        raise _Refused(empty[0], 409, {"excludedFiles": empty}, code="NO_FILES_LEFT")


def _supersede_older_versions(item):
    """The approved version replaces the older ones. Rejected versions stay Rejected."""
    older = [v.id for v in item_versions(item) if v.id < item.id and v.status != "REJECTED"]
    EvidenceItem.query.filter(EvidenceItem.id.in_(older)).update({"status": "SUPERSEDED"}, synchronize_session=False)


def _save_reviews(project_id, evidence_ids, data, batch_id):
    """Record one decision on each item, in one transaction. Returns the review rows."""
    user_id = _current_user_id()
    decision = data["decision"]

    # Lock first, then read: another review or upload may just have changed these items.
    roots = lock_items(project_id, evidence_ids)
    items = (
        EvidenceItem.query.options(joinedload(EvidenceItem.file))
        .filter(
            EvidenceItem.id.in_(evidence_ids), EvidenceItem.project_id == project_id, EvidenceItem.deleted_at.is_(None)
        )
        .order_by(EvidenceItem.id)
        .populate_existing()
        .all()
    )
    missing = sorted(set(evidence_ids) - {item.id for item in items})
    if missing:
        text = ", ".join(map(str, missing))
        raise _Refused(
            "Evidence not found", 404, {"evidenceIds": [f"Evidence not found: {text}."]}, code="EVIDENCE_NOT_FOUND"
        )
    if len({roots[item.id] for item in items}) < len(items):
        raise _Refused("Invalid review", 400, {"evidenceIds": ["Select only one version of each evidence item."]})

    ids = display_ids(project_id, evidence_ids)
    if decision == "APPROVED":
        _refuse_own_uploads(project_id, items, ids, user_id)
    _refuse_if_blocked(items, ids, decision)
    if data["excludedFiles"] is not None:
        _set_excluded_files(items, data["excludedFiles"], user_id)
    if decision == "APPROVED":
        _refuse_if_nothing_left(items, ids)

    reviews = [
        EvidenceIntakeReview(
            evidence=item,
            reviewer_id=user_id,
            decision=decision,
            checklist={key: data["checklist"].get(key, False) for key in INTAKE_CHECKLIST},
            limitations=data["limitations"],
            reason=data["reason"],
            bulk_batch_id=batch_id,
        )
        for item in items
    ]
    db.session.add_all(reviews)
    db.session.flush()  # the database trigger sets each item's new status

    if decision == "APPROVED":
        for item in items:
            _supersede_older_versions(item)
    db.session.commit()

    logging.info("Intake review %s on evidence %s by user %s", decision, evidence_ids, user_id)
    return reviews


def _run(project_id, evidence_ids, data, batch_id=None):
    """(reviews, None) or (None, error response). Nothing is saved on an error."""
    try:
        return _save_reviews(project_id, evidence_ids, data, batch_id), None
    except _Refused as refused:
        db.session.rollback()
        return None, refused.response
    except Exception as err:
        db.session.rollback()
        blocked = block_response(err)
        if blocked:
            return None, blocked
        logging.exception("Intake review failed (project %s, evidence %s)", project_id, evidence_ids)
        return None, _error("The review could not be saved. Please try again.", 500)


def _load(schema):
    """(data, None) or (None, error response)."""
    body = request.get_json(silent=True)
    try:
        return schema.load(body if isinstance(body, dict) else {}), None
    except ValidationError as err:
        if REASON_REQUIRED in err.messages.get("reason", []):
            return None, _error(REASON_REQUIRED, 400, err.messages, code="REASON_REQUIRED")
        return None, _error("Invalid review", 400, err.messages)


# ── Record a decision ───────────────────────────────────────────────────
@evidence_reviews_bp.route("/<int:evidence_id>/reviews", methods=["POST"])
@jwt_required()
@require_evidence_permission("review")
def review_evidence(project_id, evidence_id):
    """
    JSON body:
      decision       APPROVED | ON_HOLD | REJECTED (required)
      checklist      { key: true | false } – keys in status_maps.INTAKE_CHECKLIST. Keys left
                     out count as false. All 7 must be true to approve
      reason         required for ON_HOLD and REJECTED
      limitations    known limitations; also saved on the evidence item
      excludedFiles  [{ fileId, reason }] – files of the ZIP (ids from GET …/manifest) that may
                     not be used. This is the complete list: a file that is not in it is
                     included again. Leave the field out to keep the exclusions as they are
    409 when the version cannot be reviewed (already approved, quarantined, …).
    """
    if not _active_evidence(project_id, evidence_id):
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")
    data, error = _load(review_schema)
    if error:
        return error
    reviews, error = _run(project_id, [evidence_id], data)
    if error:
        return error
    return jsonify(_dump_result(reviews[0], display_ids(project_id, [evidence_id])[evidence_id])), 201


@evidence_reviews_bp.route("/reviews", methods=["POST"])
@jwt_required()
@require_evidence_permission("review")
def review_evidence_bulk(project_id):
    """Same body as the single review, plus evidenceIds (1 to 100). The decision, checklist,
    reason and limitations apply to every item. One review row is saved per item, all with
    the same bulkBatchId. If one item is refused, nothing is saved and `details` names it."""
    data, error = _load(bulk_review_schema)
    if error:
        return error
    evidence_ids = sorted(set(data["evidenceIds"]))
    batch_id = uuid.uuid4()
    reviews, error = _run(project_id, evidence_ids, data, batch_id)
    if error:
        return error
    ids = display_ids(project_id, evidence_ids)
    return jsonify({
        "bulkBatchId": str(batch_id),
        "data": [_dump_result(review, ids[review.evidence_item_id]) for review in reviews],
    }), 201


# ── History ─────────────────────────────────────────────────────────────
@evidence_reviews_bp.route("/<int:evidence_id>/reviews", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_reviews(project_id, evidence_id):
    """Every decision on every version of the item, newest first:
    { displayId, data: [reviews], excludedFiles: [{ evidenceId, version, fileId, path, reason }] }.
    excludedFiles is the current list of each version; match it to a review by evidenceId."""
    evidence = _active_evidence(project_id, evidence_id)
    if not evidence:
        return _error("Evidence not found", 404, code="EVIDENCE_NOT_FOUND")
    versions = item_versions(evidence)
    reviews = (
        EvidenceIntakeReview.query.options(
            joinedload(EvidenceIntakeReview.evidence), joinedload(EvidenceIntakeReview.reviewer)
        )
        .filter(EvidenceIntakeReview.evidence_item_id.in_([v.id for v in versions]))
        .order_by(EvidenceIntakeReview.reviewed_at.desc(), EvidenceIntakeReview.id.desc())
        .all()
    )
    return jsonify({
        "displayId": display_ids(project_id, [evidence_id])[evidence_id],
        "data": [_dump_review(review) for review in reviews],
        "excludedFiles": _excluded_files(versions),
    }), 200
