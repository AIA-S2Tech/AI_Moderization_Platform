# Certified Knowledge viewer APIs (S3-68). All routes need a valid access token.
#
#   GET  /api/projects/:projectId/certified-items/:id            one certified version (the viewer)
#   GET  /api/projects/:projectId/certified-items/:id/download   its certified file
#   POST /api/projects/:projectId/certified-items/:id/withdraw   withdraw it from reuse, with a reason
#
# The library list is GET /certified-items (certified_routes.py).
#
# Certified Knowledge design v1.2:
#   - p2: the viewer shows the exact certified version: certified by, date, validation record,
#     approved use, limitations and the evidence it came from. Download gives the frozen
#     certified copy (same SHA-256 as the reviewed version), never the working file.
#   - p3: read-only access subject to project permissions. Superseded and withdrawn versions
#     are excluded from current reuse but kept for authorized history: client viewers see
#     current versions only ("view_certified_history").
#   - Withdraw: the project lead ("withdraw_certified") takes a current version out of reuse
#     with a reason. It stays in history and cannot be reinstated (the database refuses it);
#     to use the artifact again, certify a new version.
#   - Supersede happens when a newer version of the same artifact is certified
#     (artifact_certify_routes.py); the viewer shows which version replaced it.
#
# Files are on the LOCAL storage for now, so download is a normal authenticated download.
# Signed links come with the certified bucket (DigitalOcean Spaces).

import logging
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request, send_file
from flask_jwt_extended import jwt_required

from extensions import db
from app.repositories.artifact_certify_routes import dump_certified_item
from app.repositories.artifact_details import _names
from app.repositories.constants import STORAGE_PROVIDER
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import has_permission, require_evidence_permission
from app.repositories.evidence_routes import _current_user_id
from app.repositories.evidence_versions import display_ids
from app.repositories.models import CertifiedItem
from app.repositories.status_maps import CERTIFIED_CURRENT_STATUSES, CERTIFIED_STATUS_LABELS
from app.repositories.storage import resolve_stored_file

certified_items_bp = Blueprint("certified_items", __name__)

REASON_MAX = 500   # certified_items.withdraw_reason

STATUS_MESSAGES = {
    "WITHDRAWN": "This certified version is already withdrawn.",
    "SUPERSEDED": "This certified version has been replaced by a newer certified version and is no longer offered "
    "for reuse.",
}


def _iso(value):
    return value.isoformat() if value else None


def _find(project_id, item_id, lock=False):
    query = CertifiedItem.query.filter_by(id=item_id, project_id=project_id)
    return (query.with_for_update() if lock else query).first()


def _history_refused(project_id, item):
    """403 for a client viewer opening a superseded or withdrawn version, else None."""
    if item.status in CERTIFIED_CURRENT_STATUSES or has_permission(project_id, "view_certified_history"):
        return None
    return _error(
        "This version is no longer certified for use. Your project role can open current certified versions only.",
        403,
        code="HISTORY_NOT_ALLOWED",
    )


def certified_item_details(project_id, item):
    """The viewer: the certified version, how it was approved, its evidence and its history state."""
    names = _names(
        [item.certified_by, item.withdrawn_by] + [a.approver_id for a in item.approvals]
    )
    evidence_ids = display_ids(project_id, [e.id for e in item.sources])
    newer = CertifiedItem.query.filter_by(supersedes_id=item.id).order_by(CertifiedItem.id).first()
    is_current = item.status in CERTIFIED_CURRENT_STATUSES
    return {
        **dump_certified_item(item),
        "artifactDisplayId": item.artifact.display_id,           # AR-002
        "capability": item.capability.code,                      # methodology area
        "capabilityName": item.capability.name,
        "isCurrent": is_current,                                 # offered for reuse
        "approvals": [
            {
                "approverId": a.approver_id,
                "approverName": names.get(a.approver_id),
                "role": a.approval_role,                         # PRACTITIONER_LEAD, SME, CLIENT_APPROVER
                "approvedAt": _iso(a.approved_at),
            }
            for a in sorted(item.approvals, key=lambda a: a.id)
        ],
        "sources": [
            {"id": e.id, "displayId": evidence_ids.get(e.id, e.display_id), "name": e.name, "version": e.version_label}
            for e in sorted(item.sources, key=lambda e: e.id)
        ],
        "supersededBy": newer and {"id": newer.id, "version": newer.version_label},
        "withdrawnAt": _iso(item.withdrawn_at),
        "withdrawnBy": item.withdrawn_by,
        "withdrawnByName": names.get(item.withdrawn_by),
        "withdrawReason": item.withdraw_reason,
        "downloadUrl": f"/api/projects/{project_id}/certified-items/{item.id}/download",
        "canWithdraw": is_current and has_permission(project_id, "withdraw_certified"),
    }


# ── Viewer ──────────────────────────────────────────────────────────────
@certified_items_bp.route("/<int:item_id>", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def get_certified_item(project_id, item_id):
    item = _find(project_id, item_id)
    if item is None:
        return _error("Certified item not found", 404, code="CERTIFIED_ITEM_NOT_FOUND")
    refused = _history_refused(project_id, item)
    if refused:
        return refused
    return jsonify(certified_item_details(project_id, item)), 200


# ── Download ────────────────────────────────────────────────────────────
@certified_items_bp.route("/<int:item_id>/download", methods=["GET"])
@jwt_required()
@require_evidence_permission("view")
def download_certified_item(project_id, item_id):
    """The frozen certified copy of the version (snapshot_file)."""
    item = _find(project_id, item_id)
    if item is None:
        return _error("Certified item not found", 404, code="CERTIFIED_ITEM_NOT_FOUND")
    refused = _history_refused(project_id, item)
    if refused:
        return refused

    stored = item.snapshot_file
    if stored is None or stored.upload_status != "AVAILABLE":
        return _error("The certified file is not available", 404, code="FILE_NOT_AVAILABLE")
    if stored.storage_provider != STORAGE_PROVIDER:
        return _error("Downloads from remote storage are not supported yet", 501)
    path = resolve_stored_file(stored.storage_key)
    if not path:
        logging.error("Stored file missing for certified item %s (file %s)", item.id, stored.id)
        return _error("The certified file is not available", 404, code="FILE_NOT_AVAILABLE")

    return send_file(
        path,
        mimetype=stored.mime_type or "application/octet-stream",
        as_attachment=True,
        download_name=stored.original_name,
    )


# ── Withdraw ────────────────────────────────────────────────────────────
@certified_items_bp.route("/<int:item_id>/withdraw", methods=["POST"])
@jwt_required()
@require_evidence_permission("withdraw_certified")
def withdraw_certified_item(project_id, item_id):
    """
    JSON: { "reason": "Client data was outdated" }   required, up to 500 characters
    Only a current version can be withdrawn (409 ALREADY_WITHDRAWN / SUPERSEDED).
    Returns the viewer details, 200.
    """
    data = request.get_json(silent=True) if request.is_json else None
    data = data if isinstance(data, dict) else {}
    reason = data.get("reason")
    if reason is not None and not isinstance(reason, str):
        return _error("Invalid withdrawal", 400, {"reason": ["Must be text."]})
    reason = (reason or "").replace("\x00", "").strip()
    if not reason:
        return _error("Invalid withdrawal", 400, {"reason": ["Enter why this version is being withdrawn."]})
    if len(reason) > REASON_MAX:
        return _error("Invalid withdrawal", 400, {"reason": [f"Must be {REASON_MAX} characters or fewer."]})

    # Locked, so that a run cannot pick it as an input while it is being withdrawn.
    item = _find(project_id, item_id, lock=True)
    if item is None:
        db.session.rollback()
        return _error("Certified item not found", 404, code="CERTIFIED_ITEM_NOT_FOUND")
    if item.status not in CERTIFIED_CURRENT_STATUSES:
        db.session.rollback()
        return _error(
            STATUS_MESSAGES.get(item.status, f"This version is {CERTIFIED_STATUS_LABELS[item.status]}."),
            409,
            code="ALREADY_WITHDRAWN" if item.status == "WITHDRAWN" else "SUPERSEDED",
        )

    user_id = _current_user_id()
    try:
        item.status = "WITHDRAWN"
        item.withdrawn_at = datetime.now(timezone.utc)
        item.withdrawn_by = user_id
        item.withdraw_reason = reason
        db.session.commit()
    except Exception:
        db.session.rollback()
        logging.exception("Withdrawing certified item %s failed (project %s)", item_id, project_id)
        return _error("Could not withdraw this version. Please try again.", 500)

    logging.info("Certified item %s withdrawn by user %s", item.id, user_id)
    return jsonify(certified_item_details(project_id, item)), 200
