# Evidence baseline APIs (S3-17). All routes need a valid access token.
#
#   GET   /api/projects/:projectId/evidence-baselines                 history, newest first
#   POST  /api/projects/:projectId/evidence-baselines                 create the draft
#   GET   /api/projects/:projectId/evidence-baselines/:id             one baseline with its items
#   PATCH /api/projects/:projectId/evidence-baselines/:id             change the draft (items, purpose)
#   POST  /api/projects/:projectId/evidence-baselines/:id/authorize   authorize the draft
#
# A baseline is a fixed list of approved evidence versions that runs can use.
#   - Only evidence that is Approved for Use, not revoked and not quarantined can be added.
#     This is checked again when the baseline is authorized.
#   - A project has one draft at a time. Versions are v1.0, v1.1, v1.2 …
#   - An authorized baseline never changes (the database refuses it too), and authorizing a
#     new one does not change the earlier ones.
# Who may edit the draft and who may authorize: evidence_permissions.py.

import logging
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from marshmallow import ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from app.projects.schemas import user_display_name
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import require_evidence_permission
from app.repositories.evidence_routes import _current_user_id
from app.repositories.evidence_rules import not_eligible_reason
from app.repositories.evidence_versions import display_ids
from app.repositories.models import EVIDENCE_TYPE, EvidenceBaseline, EvidenceBaselineItem, EvidenceItem, LookupValue
from app.repositories.schemas import EvidenceBaselineSchema
from app.repositories.status_maps import EVIDENCE_BASELINE_STATUS_LABELS, EVIDENCE_STATUS_LABELS

evidence_baselines_bp = Blueprint("evidence_baselines", __name__)

baseline_schema = EvidenceBaselineSchema()


def _dump_baseline(baseline):
    return {
        "id": baseline.id,
        "version": baseline.version_label,
        "status": baseline.status,
        "statusLabel": EVIDENCE_BASELINE_STATUS_LABELS[baseline.status],
        "purpose": baseline.purpose,
        "parentId": baseline.parent_baseline_id,                   # the baseline before this one
        "parentVersion": baseline.parent.version_label if baseline.parent else None,
        "itemCount": len(baseline.items),
        "createdBy": baseline.created_by,
        "createdByName": user_display_name(baseline.creator),
        "createdAt": baseline.created_at.isoformat(),
        "authorizedBy": baseline.authorized_by,
        "authorizedByName": user_display_name(baseline.authorizer) if baseline.authorizer else None,
        "authorizedAt": baseline.authorized_at.isoformat() if baseline.authorized_at else None,
    }


def _dump_with_items(baseline):
    """The baseline plus its items. `status` is the evidence version's status today, which can
    differ from its status when the baseline was authorized."""
    evidence = [item.evidence for item in baseline.items]
    ids = display_ids(baseline.project_id, [e.id for e in evidence])
    categories = LookupValue.labels(EVIDENCE_TYPE)[EVIDENCE_TYPE]
    return {
        **_dump_baseline(baseline),
        "items": [
            {
                "evidenceId": e.id,
                "displayId": ids[e.id],
                "name": e.name,
                "version": e.version_label,
                "category": e.evidence_type,
                "categoryLabel": categories.get(e.evidence_type, e.evidence_type),
                "status": e.status,
                "statusLabel": EVIDENCE_STATUS_LABELS[e.status],
                "isEligible": not_eligible_reason(e) is None,
            }
            for e in sorted(evidence, key=lambda e: (ids[e.id], e.id))
        ],
    }


def _get_baseline(project_id, baseline_id, lock=False):
    query = EvidenceBaseline.query.filter_by(id=baseline_id, project_id=project_id)
    return (query.with_for_update() if lock else query).first()


def _load():
    """(data, None) or (None, error response)."""
    body = request.get_json(silent=True)
    try:
        return baseline_schema.load(body if isinstance(body, dict) else {}), None
    except ValidationError as err:
        return None, _error("Invalid baseline", 400, err.messages)


def _check_evidence(project_id, evidence_ids):
    """Error response when an item cannot be in a baseline, or None. Locks the evidence rows,
    so an approval cannot change before the baseline is saved."""
    evidence = (
        EvidenceItem.query.filter(EvidenceItem.id.in_(evidence_ids), EvidenceItem.project_id == project_id)
        .order_by(EvidenceItem.id)
        .populate_existing()
        .with_for_update(read=True)
        .all()
    )
    missing = sorted(set(evidence_ids) - {e.id for e in evidence})
    if missing:
        text = ", ".join(map(str, missing))
        return _error(
            "Evidence not found", 404, {"evidenceIds": [f"Evidence not found: {text}."]}, code="EVIDENCE_NOT_FOUND"
        )

    ids = display_ids(project_id, [e.id for e in evidence])
    problems = [f"{ids[e.id]} {reason}." for e in evidence if (reason := not_eligible_reason(e))]
    if problems:
        message = "Only Approved for Use evidence can be included in a baseline."
        return _error(message, 409, {"evidenceIds": problems}, code="EVIDENCE_NOT_ELIGIBLE")
    return None


def _locked_error(baseline):
    status = EVIDENCE_BASELINE_STATUS_LABELS[baseline.status].lower()
    return _error(
        f"Baseline {baseline.version_label} is {status} and cannot be changed. Create a new baseline instead.",
        409,
        code="BASELINE_LOCKED",
    )


def _draft_exists_error():
    return _error(
        "The project already has a draft baseline. Change or authorize that draft first.", 409, code="DRAFT_EXISTS"
    )


# ── Read ────────────────────────────────────────────────────────────────
@evidence_baselines_bp.route("", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def list_baselines(project_id):
    """{ data: [baselines without their items] }, newest first; the draft, if any, is on top."""
    baselines = (
        EvidenceBaseline.query.options(
            selectinload(EvidenceBaseline.items),
            joinedload(EvidenceBaseline.parent),
            joinedload(EvidenceBaseline.creator),
            joinedload(EvidenceBaseline.authorizer),
        )
        .filter_by(project_id=project_id)
        .order_by(EvidenceBaseline.baseline_no.desc())
        .all()
    )
    return jsonify({"data": [_dump_baseline(b) for b in baselines]}), 200


@evidence_baselines_bp.route("/<int:baseline_id>", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def get_baseline(project_id, baseline_id):
    baseline = _get_baseline(project_id, baseline_id)
    if not baseline:
        return _error("Baseline not found", 404)
    return jsonify(_dump_with_items(baseline)), 200


# ── Draft ───────────────────────────────────────────────────────────────
@evidence_baselines_bp.route("", methods=["POST"])
@jwt_required()
@require_evidence_permission("edit_baseline_draft")
def create_baseline(project_id):
    """
    JSON body (both optional):
      purpose      baseline purpose / reason
      evidenceIds  evidence versions to include
    409 when the project already has a draft, or an item is not eligible.
    """
    data, error = _load()
    if error:
        return error

    latest = (
        EvidenceBaseline.query.filter_by(project_id=project_id).order_by(EvidenceBaseline.baseline_no.desc()).first()
    )
    if latest and latest.status == "DRAFT":
        return _draft_exists_error()

    evidence_ids = sorted(set(data.get("evidenceIds", [])))
    error = _check_evidence(project_id, evidence_ids)
    if error:
        db.session.rollback()
        return error

    number = latest.baseline_no + 1 if latest else 1
    baseline = EvidenceBaseline(
        project_id=project_id,
        baseline_no=number,
        version_label=f"v1.{number - 1}",
        purpose=data.get("purpose"),
        parent_baseline_id=latest.id if latest else None,
        created_by=_current_user_id(),
        items=[EvidenceBaselineItem(evidence_item_id=i) for i in evidence_ids],
    )
    db.session.add(baseline)
    try:
        db.session.commit()
    except IntegrityError:  # someone else created the draft at the same moment
        db.session.rollback()
        return _draft_exists_error()

    logging.info("Evidence baseline %s created in project %s", baseline.id, project_id)
    return jsonify(_dump_with_items(baseline)), 201


@evidence_baselines_bp.route("/<int:baseline_id>", methods=["PATCH"])
@jwt_required()
@require_evidence_permission("edit_baseline_draft")
def update_baseline(project_id, baseline_id):
    """Change the draft. Same body as create; a field that is left out stays as it is.
    evidenceIds is the complete list: send it with an id added or removed."""
    data, error = _load()
    if error:
        return error
    baseline = _get_baseline(project_id, baseline_id, lock=True)
    if not baseline:
        return _error("Baseline not found", 404)
    if baseline.status != "DRAFT":
        return _locked_error(baseline)

    if "evidenceIds" in data:
        wanted = set(data["evidenceIds"])
        error = _check_evidence(project_id, wanted)
        if error:
            db.session.rollback()
            return error
        kept = [item for item in baseline.items if item.evidence_item_id in wanted]
        added = wanted - {item.evidence_item_id for item in kept}
        baseline.items = kept + [EvidenceBaselineItem(evidence_item_id=i) for i in sorted(added)]
    if "purpose" in data:
        baseline.purpose = data["purpose"]
    db.session.commit()
    return jsonify(_dump_with_items(baseline)), 200


# ── Authorize ───────────────────────────────────────────────────────────
@evidence_baselines_bp.route("/<int:baseline_id>/authorize", methods=["POST"])
@jwt_required()
@require_evidence_permission("authorize_baseline")
def authorize_baseline(project_id, baseline_id):
    """Authorize the draft; from then on it is read-only. No body. 409 when it is empty, or
    when an item is no longer eligible (e.g. replaced by a newer approved version)."""
    baseline = _get_baseline(project_id, baseline_id, lock=True)
    if not baseline:
        return _error("Baseline not found", 404)
    if baseline.status != "DRAFT":
        return _locked_error(baseline)
    if not baseline.items:
        return _error("Add at least one evidence item before authorizing.", 409, code="BASELINE_EMPTY")
    error = _check_evidence(project_id, [item.evidence_item_id for item in baseline.items])
    if error:
        db.session.rollback()
        return error

    baseline.status = "AUTHORIZED"
    baseline.authorized_by = _current_user_id()
    baseline.authorized_at = datetime.now(timezone.utc)
    db.session.commit()
    logging.info("Evidence baseline %s authorized by user %s", baseline.id, baseline.authorized_by)
    return jsonify(_dump_with_items(baseline)), 200
