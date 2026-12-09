# Workspace deliverables API (S2-31). Needs a valid access token.
#
#   GET /api/projects/:projectId/workspaces/:capabilityCode/deliverables
#       the workspace's deliverables – in scope (with status) or out of scope (app/scope/progress.py)
#
# capabilityCode is the capability code, e.g. "legacy-discovery". Deliverable ids are their
# codes, e.g. "system-overview".

from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required

from extensions import db
from app.core.models import Capability, Project
from app.scope.progress import workspace_deliverables

scope_workspaces_bp = Blueprint("scope_workspaces", __name__)


def _error(message, status):
    return jsonify({"error": message}), status


@scope_workspaces_bp.route("/<string:capability_code>/deliverables", methods=["GET"])
@jwt_required()
def get_workspace_deliverables(project_id, capability_code):
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    capability = Capability.query.filter_by(code=capability_code, is_active=True).first()
    if not capability:
        return _error("Workspace not found", 404)
    return jsonify(workspace_deliverables(project, capability)), 200
