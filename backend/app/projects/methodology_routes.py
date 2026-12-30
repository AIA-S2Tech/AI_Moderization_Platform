# Methodology APIs for project setup (S2-30). All routes need a valid access token.
#
#   GET /api/methodology-versions?status=PUBLISHED      versions for the Methodology version picker
#                                                       (Create project, step 1); status is optional
#   GET /api/methodology-versions/:versionId/deliverables
#                                                       the version's deliverables grouped by workspace,
#                                                       with their actions and prerequisites (Configure
#                                                       scope cards, step 2)
#
# Deliverables, actions and workspaces are returned by their code (system-overview,
# generate-system-overview, legacy-discovery) – the same ids the scope APIs (S2-27) use.
# Status values are codes (PUBLISHED, …); the UI maps codes to labels.
# Tables and models: app/scope/models.py (S2-25), app/core/models.py.

from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required
from sqlalchemy.orm import selectinload

from extensions import db
from app.core.models import Capability, CapabilityAction
from app.scope.models import METHODOLOGY_STATUSES, Deliverable, DeliverablePrerequisite, MethodologyVersion

methodology_bp = Blueprint("methodology", __name__)


def _error(message, status, details=None):
    body = {"error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


def dump_version(version):
    return {
        "id": version.id,
        "version": version.version_label,     # e.g. v1.0
        "name": version.name,
        "status": version.status,             # DRAFT, PUBLISHED, RETIRED
        "publishedAt": version.published_at.isoformat() if version.published_at else None,
    }


# ── Versions ────────────────────────────────────────────────────────────
@methodology_bp.route("", methods=["GET"])
@jwt_required()
def list_versions():
    status = (request.args.get("status") or "").strip().upper()
    if status and status not in METHODOLOGY_STATUSES:
        return _error(
            "Invalid query parameters", 400, {"status": [f"Must be one of: {', '.join(METHODOLOGY_STATUSES)}."]}
        )

    query = MethodologyVersion.query
    if status:
        query = query.filter(MethodologyVersion.status == status)
    versions = query.order_by(MethodologyVersion.published_at.desc().nullslast(), MethodologyVersion.id.desc()).all()
    return jsonify({"data": [dump_version(v) for v in versions]}), 200


# ── Deliverables of a version, by workspace ─────────────────────────────
@methodology_bp.route("/<int:version_id>/deliverables", methods=["GET"])
@jwt_required()
def list_version_deliverables(version_id):
    version = db.session.get(MethodologyVersion, version_id)
    if not version:
        return _error("Methodology version not found", 404)

    deliverables = (
        Deliverable.query.filter_by(methodology_version_id=version.id, is_active=True)
        .options(
            selectinload(Deliverable.actions),
            selectinload(Deliverable.prerequisites).selectinload(DeliverablePrerequisite.prerequisite),
        )
        .order_by(Deliverable.sequence_no, Deliverable.id)
        .all()
    )
    action_ids = {a.capability_action_id for d in deliverables for a in d.actions}
    action_codes = dict(
        db.session.query(CapabilityAction.id, CapabilityAction.code).filter(CapabilityAction.id.in_(action_ids)).all()
    ) if action_ids else {}

    def dump_deliverable(d):
        actions = sorted(d.actions, key=lambda a: (a.sequence_no, a.id))
        return {
            "id": d.code,
            "name": d.name,
            "description": d.description,
            "outputArtifactType": d.output_artifact_type,
            # Action codes, in order; PRIMARY produces the deliverable, SUPPORTING feeds it.
            "actions": [action_codes[a.capability_action_id] for a in actions],
            "actionRoles": {action_codes[a.capability_action_id]: a.role for a in actions},
            # required FALSE = warning only; TRUE blocks activation while unmet.
            "prerequisites": [
                {"id": p.prerequisite.code, "required": p.is_required, "note": p.note}
                for p in sorted(d.prerequisites, key=lambda p: p.prerequisite.sort_key)  # methodology order
            ],
        }

    # Every active workspace, in methodology order – also those with no deliverables in
    # this version, so the Configure scope screen always shows all five cards.
    by_capability = {}
    for d in deliverables:
        by_capability.setdefault(d.capability_id, []).append(d)
    capabilities = Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no).all()

    return jsonify({
        "methodologyVersion": dump_version(version),
        "data": [
            {
                "capability": c.code,       # e.g. legacy-discovery
                "step": c.sequence_no,      # 1–5
                "label": c.name,
                "deliverables": [dump_deliverable(d) for d in by_capability.get(c.id, [])],
            }
            for c in capabilities
        ],
    }), 200
