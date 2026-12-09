# Project setup APIs (S2-30). All routes need a valid access token (Authorization: Bearer …).
#
#   POST  /api/projects                       create a Draft project (Create project, step 1)
#   GET   /api/projects/:projectId            one project (reopen a saved draft)
#   PATCH /api/projects/:projectId            update a Draft project's details (Save draft)
#   GET   /api/projects/:projectId/members    project members; ?role=LEAD for the lead picker
#   GET   /api/projects/lead-options          people who can be picked as project lead on Create
#                                             project (active users; S2-20)
#
# Body (JSON, camelCase):
#   client                 client name (required) – an existing client is reused, matched
#                          case-insensitively, otherwise a new client is created
#   name                   project name (required)
#   system                 system / application, e.g. Eligibility Mainframe (ELIG)
#   methodologyVersionId   a PUBLISHED methodology version (GET /api/methodology-versions?status=PUBLISHED)
#   leadId                 user id of the project lead; also added as a LEAD member
#   description            optional
#
# The project `code` (unique, e.g. MMIS) is not on the form; it is generated from the
# project name's initials. Projects are created as DRAFT; Review & activate (S2-12 /
# S2-33) makes them ACTIVE. Only DRAFT projects can be changed here.
#
# The methodology endpoints (versions, deliverables by workspace) are in methodology_routes.py.

import logging
import re

from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from marshmallow import ValidationError
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError

from extensions import db
from app.core.models import PROJECT_ROLES, Client, Project, ProjectMember
from app.projects.schemas import ProjectDraftSchema, dump_member, dump_project, user_display_name
from app.scope.models import MethodologyVersion, ProjectScopeVersion
from app.users.models import User

projects_bp = Blueprint("projects", __name__)

create_schema = ProjectDraftSchema()
update_schema = ProjectDraftSchema(partial=True)

CODE_MAX_LENGTH = 50


def _error(message, status, details=None):
    body = {"error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


def _current_user_id():
    return int(get_jwt_identity())


def _json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValidationError({"_body": ["Send a JSON object."]})
    return data


# ── Helpers ─────────────────────────────────────────────────────────────
def _published_methodology_label(version_id):
    """Label of a PUBLISHED methodology version (e.g. v1.0), or None."""
    version = db.session.get(MethodologyVersion, version_id)
    return version.version_label if version and version.status == "PUBLISHED" else None


def _methodology_label(version_id):
    if version_id is None:
        return None
    version = db.session.get(MethodologyVersion, version_id)
    return version.version_label if version else None


def _letters_code(text_value, max_length):
    """Upper-case code from text: initials of 2+ words ("State Medicaid MMIS" → SMM),
    otherwise the word itself ("Eligibility" → ELIGIBILITY)."""
    words = re.findall(r"[A-Za-z0-9]+", text_value)
    if not words:
        return "P"
    code = "".join(w[0] for w in words) if len(words) > 1 else words[0]
    return code.upper()[:max_length]


def _unique_code(model, base, max_length=CODE_MAX_LENGTH):
    """base, or base-2, base-3 … – the first one not used in model.code."""
    taken = {
        row[0]
        for row in db.session.query(model.code).filter(model.code.like(f"{base}%")).all()
    }
    if base not in taken:
        return base
    n = 2
    while True:
        suffix = f"-{n}"
        candidate = f"{base[: max_length - len(suffix)]}{suffix}"
        if candidate not in taken:
            return candidate
        n += 1


def _find_or_create_client(name):
    client = Client.query.filter(func.lower(Client.name) == name.lower()).first()
    if client:
        return client
    client = Client(name=name, code=_unique_code(Client, _letters_code(name, 50)))
    db.session.add(client)
    return client


def _check_references(data, errors):
    """Validate methodologyVersionId / leadId when present. Returns the methodology label."""
    label = None
    if data.get("methodologyVersionId") is not None:
        label = _published_methodology_label(data["methodologyVersionId"])
        if label is None:
            errors["methodologyVersionId"] = ["Must be a published methodology version."]
    if data.get("leadId") is not None:
        lead = db.session.get(User, data["leadId"])
        if not lead or not lead.is_active:
            errors["leadId"] = ["Must be an active user."]
    return label


def _set_lead(project, lead_id, added_by):
    """Make lead_id the project lead and its only LEAD member."""
    project.project_lead_id = lead_id
    for member in project.members.filter_by(project_role="LEAD").all():
        if member.user_id != lead_id:
            project.members.remove(member)
    if lead_id is not None and not project.members.filter_by(project_role="LEAD", user_id=lead_id).first():
        project.members.append(ProjectMember(user_id=lead_id, project_role="LEAD", added_by=added_by))


def _commit_or_conflict():
    try:
        db.session.commit()
        return None
    except IntegrityError:
        db.session.rollback()
        logging.exception("Project save failed")
        return _error("The project could not be saved because it conflicts with existing data. Please try again.", 409)


# ── Create ──────────────────────────────────────────────────────────────
@projects_bp.route("", methods=["POST"])
@jwt_required()
def create_project():
    try:
        data = create_schema.load(_json_body())
        errors = {}
    except ValidationError as err:
        data, errors = None, dict(err.messages)
    if data is not None:
        methodology_label = _check_references(data, errors)
    if errors:
        return _error("Invalid project", 400, errors)

    user_id = _current_user_id()
    project = Project(
        client=_find_or_create_client(data["client"]),
        code=_unique_code(Project, _letters_code(data["name"], 20)),
        name=data["name"],
        system_name=data["system"],
        description=data["description"],
        methodology_version_id=data["methodologyVersionId"],
        status="DRAFT",
        created_by=user_id,
    )
    if methodology_label:
        project.methodology_version = methodology_label
    db.session.add(project)
    _set_lead(project, data["leadId"], user_id)

    conflict = _commit_or_conflict()
    if conflict:
        return conflict
    logging.info("Project %s (%s) created as DRAFT by user %s", project.id, project.code, user_id)
    return jsonify(dump_project(project, methodology_label)), 201


# ── Read ────────────────────────────────────────────────────────────────
@projects_bp.route("/<int:project_id>", methods=["GET"])
@jwt_required()
def get_project(project_id):
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    return jsonify(dump_project(project, _methodology_label(project.methodology_version_id))), 200


# ── Update (Draft only) ─────────────────────────────────────────────────
@projects_bp.route("/<int:project_id>", methods=["PATCH"])
@jwt_required()
def update_project(project_id):
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)
    if project.status != "DRAFT":
        return _error("Only a draft project can be changed here.", 409)

    try:
        data = update_schema.load(_json_body())
        errors = {}
    except ValidationError as err:
        data, errors = None, dict(err.messages)
    if data is not None:
        # partial=True still fills load_default values; only apply keys that were sent.
        sent = set(request.get_json(silent=True) or {})
        data = {key: value for key, value in data.items() if key in sent}
        if not data:
            errors["_body"] = ["Send at least one field to change."]
        else:
            _check_references(data, errors)
    if errors:
        return _error("Invalid project", 400, errors)

    # Scope versions hold deliverables of the current methodology version, so it cannot
    # change once a scope has been saved (Configure scope, S2-27).
    if (
        "methodologyVersionId" in data
        and data["methodologyVersionId"] != project.methodology_version_id
        and ProjectScopeVersion.query.filter_by(project_id=project.id).first()
    ):
        return _error("The methodology version cannot be changed after the scope has been saved.", 409)

    user_id = _current_user_id()
    if "client" in data:
        project.client = _find_or_create_client(data["client"])
    if "name" in data:
        project.name = data["name"]
    if "system" in data:
        project.system_name = data["system"]
    if "description" in data:
        project.description = data["description"]
    if "methodologyVersionId" in data:
        project.methodology_version_id = data["methodologyVersionId"]
        label = _methodology_label(data["methodologyVersionId"])
        if label:
            project.methodology_version = label
    if "leadId" in data:
        _set_lead(project, data["leadId"], user_id)

    conflict = _commit_or_conflict()
    if conflict:
        return conflict
    logging.info("Project %s updated by user %s", project.id, user_id)
    return jsonify(dump_project(project, _methodology_label(project.methodology_version_id))), 200


# ── Members ─────────────────────────────────────────────────────────────
@projects_bp.route("/lead-options", methods=["GET"])
@jwt_required()
def list_lead_options():
    """Active users, by name - the Project lead picker of a project that does not exist yet.
    (There is no global LEAD role: the chosen user becomes the project's LEAD member.)"""
    users = User.query.filter(User.is_active.is_(True)).all()
    options = sorted(
        ({"id": u.id, "name": user_display_name(u), "email": u.email} for u in users),
        key=lambda o: o["name"].lower(),
    )
    return jsonify({"data": options}), 200


@projects_bp.route("/<int:project_id>/members", methods=["GET"])
@jwt_required()
def list_members(project_id):
    """?role=LEAD (or PRACTITIONER, SME, APPROVER, CLIENT_VIEWER) – optional."""
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)

    role = (request.args.get("role") or "").strip().upper()
    if role and role not in PROJECT_ROLES:
        return _error("Invalid query parameters", 400, {"role": [f"Must be one of: {', '.join(PROJECT_ROLES)}."]})

    query = project.members
    if role:
        query = query.filter_by(project_role=role)
    members = query.order_by(ProjectMember.added_at, ProjectMember.id).all()
    return jsonify({"data": [dump_member(m) for m in members]}), 200
