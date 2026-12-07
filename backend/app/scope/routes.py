# Scope draft APIs (S2-27, part 1). All routes need a valid access token.
#
#   GET  /api/projects/:projectId/scope              active scope + open draft (null when none)
#   PUT  /api/projects/:projectId/scope/draft        save the selected deliverables as the draft
#
# Deliverables are sent and returned by their code (e.g. "system-overview"), the ids the
# frontend uses (config/methodology.js). Response keys are camelCase, like the evidence API,
# and match the scope service shapes (frontend/src/services/scope.service.js).

import logging

from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from marshmallow import Schema, ValidationError, fields

from extensions import db
from app.core.models import Project
from app.scope.models import (
    Deliverable,
    ProjectScopeItem,
    ProjectScopeVersion,
)

scope_bp = Blueprint("scope", __name__)


class DeliverableSelectionSchema(Schema):
    """Body of PUT /scope/draft."""

    deliverableIds = fields.List(fields.String(), required=True)


selection_schema = DeliverableSelectionSchema()


def _error(message, status, details=None):
    body = {"error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


def _scope_version(project, status):
    return ProjectScopeVersion.query.filter_by(project_id=project.id, status=status).first()


def _methodology_deliverables(project):
    return Deliverable.query.filter_by(methodology_version_id=project.methodology_version_id).all()


def _serialize_version(version, all_deliverables):
    """Version with its deliverable ids and counts: "3 / 5 workspaces | 8 / 13 deliverables"."""
    if not version:
        return None
    selected = sorted(version.deliverables, key=lambda d: d.sort_key)
    return {
        "id": version.id,
        "version": version.version_label,
        "title": version.title,
        "status": version.status,
        "reason": version.reason,
        "effectiveDate": version.effective_date.isoformat() if version.effective_date else None,
        "requestedBy": version.requested_by,
        "authorizedBy": version.authorized_by,
        "authorizedAt": version.authorized_at.isoformat() if version.authorized_at else None,
        "deliverableIds": [d.code for d in selected],
        "workspaces": len({d.capability_id for d in selected}),
        "totalWorkspaces": len({d.capability_id for d in all_deliverables}),
        "deliverables": len(selected),
        "totalDeliverables": len(all_deliverables),
    }


def _load_selection(project):
    """Read deliverableIds from the body → Deliverable rows. Raises ValidationError."""
    data = selection_schema.load(request.get_json(silent=True) or {})
    codes = data["deliverableIds"]
    if len(set(codes)) != len(codes):
        raise ValidationError({"deliverableIds": ["Must not contain the same deliverable twice."]})

    by_code = {d.code: d for d in _methodology_deliverables(project)}
    unknown = [code for code in codes if code not in by_code]
    if unknown:
        raise ValidationError(
            {"deliverableIds": [f"Not in this project's methodology version: {', '.join(unknown)}."]}
        )
    return [by_code[code] for code in codes]


def _next_version_no(project):
    last = db.session.query(db.func.max(ProjectScopeVersion.version_no)).filter_by(project_id=project.id).scalar()
    return (last or 0) + 1


def _version_label(version_no):
    # 1 → v1.0, 2 → v1.1, 3 → v1.2 … – the same labels as the frontend scope service.
    return f"v1.{version_no - 1}"


# ── Active + draft ──────────────────────────────────────────────────────
@scope_bp.route("", methods=["GET"])
@jwt_required()
def get_scope(project_id):
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)

    all_deliverables = _methodology_deliverables(project)
    return jsonify({
        "projectId": project.id,
        "active": _serialize_version(_scope_version(project, "ACTIVE"), all_deliverables),
        "draft": _serialize_version(_scope_version(project, "DRAFT"), all_deliverables),
    }), 200


# ── Save draft ──────────────────────────────────────────────────────────
@scope_bp.route("/draft", methods=["PUT"])
@jwt_required()
def save_scope_draft(project_id):
    """
    Body: { "deliverableIds": ["system-overview", …] }
    Replaces the draft's deliverables. Creates the draft (next version label) when the
    project has none. The active scope and earlier versions are never changed.
    """
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    if not project.methodology_version_id:
        return _error("Project has no methodology version", 409)
    try:
        selected = _load_selection(project)
    except ValidationError as err:
        return _error("Invalid scope", 400, err.messages)

    draft = _scope_version(project, "DRAFT")
    created = draft is None
    if created:
        version_no = _next_version_no(project)
        draft = ProjectScopeVersion(
            project_id=project.id,
            version_no=version_no,
            version_label=_version_label(version_no),
            methodology_version_id=project.methodology_version_id,
            status="DRAFT",
            requested_by=int(get_jwt_identity()),
        )
        db.session.add(draft)
    # Keep the rows of deliverables that stay selected, add the new ones, drop the rest.
    existing = {item.deliverable_id: item for item in draft.items}
    draft.items = [existing.get(d.id) or ProjectScopeItem(deliverable=d) for d in selected]
    db.session.commit()

    logging.info("Scope draft %s saved for project %s (%s deliverables)", draft.id, project.id, len(selected))
    return jsonify(_serialize_version(draft, _methodology_deliverables(project))), 201 if created else 200

