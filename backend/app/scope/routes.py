# Scope draft & dependency check APIs (S2-27). All routes need a valid access token.
#
#   GET  /api/projects/:projectId/scope              active scope + open draft (null when none)
#   PUT  /api/projects/:projectId/scope/draft        save the selected deliverables as the draft
#   POST /api/projects/:projectId/scope/draft/check  missing prerequisites of the draft, and the ones
#                                                    existing certified items already satisfy; with
#                                                    { deliverableIds } it checks that selection
#                                                    instead, without saving it (S2-20)
#
# Scope proposal, authorize & history (S2-33):
#   POST /api/projects/:projectId/scope/draft/submit                  save the proposal: reason, effective
#                                                                     date, title (Save proposal, Screen 5)
#   POST /api/projects/:projectId/scope/versions/:versionId/authorize LEAD / APPROVER of the project only:
#                                                                     draft → ACTIVE, previous → SUPERSEDED
#   GET  /api/projects/:projectId/scope/versions                      scope history with counts and changes
# Submit and authorize write audit_log rows. Authorize also updates project_deliverables and
# project_capabilities.in_scope (workspace out of scope). Nothing is ever deleted: superseded
# versions, deliverable statuses and artifacts are kept.
#
# Deliverables are sent and returned by their code (e.g. "system-overview"), the ids the
# frontend uses (config/methodology.js). Response keys are camelCase, like the evidence API,
# and match the scope service shapes (frontend/src/services/scope.service.js).

import logging
from datetime import date, datetime, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from marshmallow import Schema, ValidationError, fields, pre_load, validate
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from extensions import db
from app.core.models import AuditLog, Capability, Project, ProjectMember
from app.dashboard.models import ProjectCapability
from app.users.models import User
from app.scope.models import (
    Deliverable,
    DeliverablePrerequisite,
    ProjectDeliverable,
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


# ── Dependency check ────────────────────────────────────────────────────
@scope_bp.route("/draft/check", methods=["POST"])
@jwt_required()
def check_scope_draft(project_id):
    """
    Checks the project's saved draft scope. A prerequisite that is not selected is "missing",
    unless the project already has a certified item for it – then it is "satisfied".
    Each entry says whether the prerequisite is required (is_required FALSE = warning only).

    Optional body { "deliverableIds": [...] }: checks that selection instead, without saving
    it - the Configure scope screen re-checks on every change before Save draft (S2-20).
    """
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)

    body = request.get_json(silent=True)
    if isinstance(body, dict) and "deliverableIds" in body:
        try:
            selected = _load_selection(project)
        except ValidationError as err:
            return _error("Invalid scope", 400, err.messages)
    else:
        draft = _scope_version(project, "DRAFT")
        if not draft:
            return _error("This project has no draft scope", 404)
        selected = draft.deliverables
    missing, satisfied = _dependency_check(project, selected)
    return jsonify({"missing": missing, "satisfied": satisfied}), 200


def _dependency_check(project, selected):
    """(missing, satisfied) prerequisites of the selected deliverables - see check_scope_draft."""
    selected_ids = {d.id for d in selected}
    certified = {
        row.deliverable_id: row.certified_item_id
        for row in ProjectDeliverable.query.filter(
            ProjectDeliverable.project_id == project.id,
            ProjectDeliverable.certified_item_id.isnot(None),
        )
    }
    prerequisites = (
        DeliverablePrerequisite.query.filter(DeliverablePrerequisite.deliverable_id.in_(selected_ids)).all()
        if selected_ids
        else []
    )
    deliverables = {d.id: d for d in _methodology_deliverables(project)}

    def order(p):
        return deliverables[p.deliverable_id].sort_key, deliverables[p.prerequisite_deliverable_id].sort_key

    missing, satisfied = [], []
    for p in sorted(prerequisites, key=order):
        if p.prerequisite_deliverable_id in selected_ids:
            continue
        entry = {
            "deliverableId": deliverables[p.deliverable_id].code,
            "prerequisiteId": deliverables[p.prerequisite_deliverable_id].code,
            "required": p.is_required,
        }
        if p.prerequisite_deliverable_id in certified:
            satisfied.append({**entry, "certifiedItemId": certified[p.prerequisite_deliverable_id]})
        else:
            missing.append(entry)
    return missing, satisfied


# ── Proposal, authorize & history (S2-33) ───────────────────────────────
SCOPE_AUTHORIZER_ROLES = ("LEAD", "APPROVER")   # project roles (project_members)


class ScopeProposalSchema(Schema):
    """Body of POST /scope/draft/submit."""

    reason = fields.String(required=True, validate=validate.Length(min=1, max=2000))
    effectiveDate = fields.Date(load_default=None, allow_none=True)   # YYYY-MM-DD; null = on authorization
    title = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=150))

    @pre_load
    def _strip(self, data, **_kwargs):
        if not isinstance(data, dict):
            return data
        cleaned = {k: v.strip() if isinstance(v, str) else v for k, v in data.items()}
        for key in ("effectiveDate", "title"):
            if cleaned.get(key) == "":
                cleaned[key] = None
        return cleaned


proposal_schema = ScopeProposalSchema()


def _current_user_id():
    return int(get_jwt_identity())


def _user_names(user_ids):
    """{user id: display name} - profile name, otherwise the email."""
    ids = {i for i in user_ids if i}
    if not ids:
        return {}
    names = {}
    for user in User.query.filter(User.id.in_(ids)).all():
        profile = getattr(user, "profile", None)
        full = " ".join(p for p in (getattr(profile, "first_name", None), getattr(profile, "last_name", None)) if p)
        names[user.id] = full or user.email
    return names


def _can_authorize(project, user_id):
    """The project lead, or a LEAD / APPROVER member of the project."""
    if project.project_lead_id == user_id:
        return True
    member = ProjectMember.query.filter(
        ProjectMember.project_id == project.id,
        ProjectMember.user_id == user_id,
        ProjectMember.project_role.in_(SCOPE_AUTHORIZER_ROLES),
    ).first()
    return member is not None


def _codes(deliverables):
    return [d.code for d in sorted(deliverables, key=lambda d: d.sort_key)]


def _changes(version, base):
    """Deliverable codes added / removed compared with `base` (the scope it replaces)."""
    now = {d.id: d for d in version.deliverables}
    before = {d.id: d for d in base.deliverables} if base else {}
    return {
        "added": _codes(d for i, d in now.items() if i not in before),
        "removed": _codes(d for i, d in before.items() if i not in now),
    }


def _history_entry(version, base, all_deliverables, names):
    entry = _serialize_version(version, all_deliverables)
    entry.update({
        "requestedByName": names.get(version.requested_by),
        "requestedAt": version.requested_at.isoformat() if version.requested_at else None,
        "authorizedByName": names.get(version.authorized_by),
        "supersedesVersionId": version.supersedes_version_id,
        "comparedWith": base.version_label if base else None,   # the version added / removed refer to
        **_changes(version, base),
    })
    return entry


@scope_bp.route("/draft/submit", methods=["POST"])
@jwt_required()
def submit_scope_draft(project_id):
    """
    Body: { "reason": "Client requests roadmap planning", "effectiveDate": "2026-12-15" | null,
            "title": "Proposed change" | null }
    Saves the proposal on the open draft; it stays DRAFT until it is authorized.
    """
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    try:
        data = proposal_schema.load(request.get_json(silent=True) or {})
    except ValidationError as err:
        return _error("Invalid proposal", 400, err.messages)
    if data["effectiveDate"] and data["effectiveDate"] < date.today():
        return _error("Invalid proposal", 400, {"effectiveDate": ["Must be today or later."]})

    draft = _scope_version(project, "DRAFT")
    if not draft:
        return _error("This project has no draft scope", 404)
    if not draft.items:
        return _error("Select at least one deliverable before submitting the proposal.", 409)

    user_id = _current_user_id()
    draft.reason = data["reason"]
    draft.effective_date = data["effectiveDate"]
    draft.title = data["title"] or draft.title or "Proposed change"
    draft.requested_by = user_id
    draft.requested_at = datetime.now(timezone.utc)
    AuditLog.record(
        project_id=project.id,
        entity_type="SCOPE_VERSION",
        entity_id=draft.id,
        action="SUBMITTED",
        actor_id=user_id,
        details={
            "version": draft.version_label,
            "reason": draft.reason,
            "effectiveDate": draft.effective_date.isoformat() if draft.effective_date else None,
            "deliverableIds": _codes(draft.deliverables),
        },
        ip_address=request.remote_addr,
    )
    db.session.commit()

    logging.info("Scope draft %s submitted for project %s by user %s", draft.id, project.id, user_id)
    names = _user_names([draft.requested_by])
    base = _scope_version(project, "ACTIVE")
    return jsonify(_history_entry(draft, base, _methodology_deliverables(project), names)), 200


@scope_bp.route("/versions/<int:version_id>/authorize", methods=["POST"])
@jwt_required()
def authorize_scope_version(project_id, version_id):
    """
    The draft becomes ACTIVE and the previous active version SUPERSEDED. Deliverables added
    get a project_deliverables row (NOT_STARTED); ones removed are marked out of scope -
    their status, certified items and artifacts are kept. A DRAFT project becomes ACTIVE
    when its first scope is authorized. Refused while a required prerequisite is missing.
    """
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    user_id = _current_user_id()
    if not _can_authorize(project, user_id):
        return _error("Only the project lead or an approver can authorize a scope change.", 403)

    version = db.session.get(ProjectScopeVersion, version_id)
    if not version or version.project_id != project.id:
        return _error("Scope version not found", 404)
    if version.status != "DRAFT":
        return _error("Only a draft scope can be authorized.", 409)
    selected = version.deliverables
    if not selected:
        return _error("Select at least one deliverable before authorizing.", 409)
    missing, _satisfied = _dependency_check(project, selected)
    blocking = [m for m in missing if m["required"]]
    if blocking:
        return _error("Add the required inputs before authorizing.", 409, {"missing": blocking})

    previous = _scope_version(project, "ACTIVE")
    changes = _changes(version, previous)
    try:
        _activate(project, version, previous, selected, changes, user_id)
        db.session.commit()
    except IntegrityError:
        # Another authorization of this project was saved at the same moment.
        db.session.rollback()
        logging.exception("Scope authorization conflict for project %s", project.id)
        return _error("The scope was changed by someone else. Reload and try again.", 409)

    logging.info(
        "Scope %s (%s) authorized for project %s by user %s", version.id, version.version_label, project.id, user_id
    )
    names = _user_names([version.requested_by, version.authorized_by])
    return jsonify(_history_entry(version, previous, _methodology_deliverables(project), names)), 200


def _activate(project, version, previous, selected, changes, user_id):
    """Make `version` the active scope (see authorize_scope_version). Does not commit."""
    if previous:
        previous.status = "SUPERSEDED"
        db.session.flush()   # only one ACTIVE version per project (unique index)

    version.status = "ACTIVE"
    version.authorized_by = user_id
    version.authorized_at = datetime.now(timezone.utc)
    version.effective_date = version.effective_date or date.today()
    version.supersedes_version_id = previous.id if previous else None
    version.title = version.title or ("Scope change" if previous else "Initial baseline")
    project.active_scope_version_id = version.id
    project_activated = project.status == "DRAFT"
    if project_activated:
        project.status = "ACTIVE"

    # project_deliverables: one row per deliverable that has ever been in scope; never deleted.
    rows = {r.deliverable_id: r for r in ProjectDeliverable.query.filter_by(project_id=project.id)}
    selected_ids = {d.id for d in selected}
    for d in selected:
        row = rows.get(d.id)
        if row is None:
            db.session.add(ProjectDeliverable(project_id=project.id, deliverable_id=d.id, updated_by=user_id))
        elif not row.in_scope:
            row.in_scope = True
            row.updated_by = user_id
    for deliverable_id, row in rows.items():
        if deliverable_id not in selected_ids and row.in_scope:
            row.in_scope = False
            row.updated_by = user_id

    # project_capabilities.in_scope: a workspace is in scope while one of its deliverables is.
    in_scope_capabilities = {d.capability_id for d in selected}
    stored = {r.capability_id: r for r in ProjectCapability.query.filter_by(project_id=project.id)}
    for capability in Capability.query.filter_by(is_active=True):
        in_scope = capability.id in in_scope_capabilities
        row = stored.get(capability.id)
        if row is None:
            db.session.add(ProjectCapability(
                project_id=project.id, capability_id=capability.id, in_scope=in_scope, updated_by=user_id
            ))
        elif row.in_scope != in_scope:
            row.in_scope = in_scope
            row.updated_by = user_id

    AuditLog.record(
        project_id=project.id,
        entity_type="SCOPE_VERSION",
        entity_id=version.id,
        action="AUTHORIZED",
        actor_id=user_id,
        details={
            "version": version.version_label,
            "supersededVersion": previous.version_label if previous else None,
            "projectActivated": project_activated,
            **changes,
        },
        ip_address=request.remote_addr,
    )


@scope_bp.route("/versions", methods=["GET"])
@jwt_required()
def list_scope_versions(project_id):
    """Scope history, oldest first. added / removed compare each version with the scope it
    replaced; the open draft is compared with the active scope."""
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)

    versions = (
        ProjectScopeVersion.query.filter_by(project_id=project.id)
        .options(selectinload(ProjectScopeVersion.items).selectinload(ProjectScopeItem.deliverable))
        .order_by(ProjectScopeVersion.version_no)
        .all()
    )
    by_id = {v.id: v for v in versions}
    active = next((v for v in versions if v.status == "ACTIVE"), None)
    names = _user_names([v.requested_by for v in versions] + [v.authorized_by for v in versions])
    all_deliverables = _methodology_deliverables(project)

    def base_of(v):
        return active if v.status == "DRAFT" else by_id.get(v.supersedes_version_id)

    return jsonify({
        "projectId": project.id,
        "data": [_history_entry(v, base_of(v), all_deliverables, names) for v in versions],
    }), 200
