# Request / response schemas for the project setup APIs (S2-30).
# Keys are camelCase and follow the Create project form (frontend/src/pages/projects/
# CreateProjectPage.jsx): client, name, system, methodologyVersionId, leadId.

from marshmallow import Schema, fields, pre_load, validate


class ProjectDraftSchema(Schema):
    """POST /api/projects (all required fields) and PATCH /api/projects/:id (partial=True)."""

    client = fields.String(required=True, validate=validate.Length(min=1, max=200))   # client name
    name = fields.String(required=True, validate=validate.Length(min=1, max=200))
    system = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=200))
    methodologyVersionId = fields.Integer(load_default=None, allow_none=True, strict=True)
    leadId = fields.Integer(load_default=None, allow_none=True, strict=True)
    description = fields.String(load_default=None, allow_none=True, validate=validate.Length(max=5000))

    @pre_load
    def _strip(self, data, **_kwargs):
        # Trim text; an empty optional field means "not set".
        if not isinstance(data, dict):
            return data
        cleaned = {}
        for key, value in data.items():
            if isinstance(value, str):
                value = value.strip()
                if value == "" and key in ("system", "description", "methodologyVersionId", "leadId"):
                    value = None
            cleaned[key] = value
        return cleaned


def user_display_name(user):
    profile = getattr(user, "profile", None)
    if profile and (profile.first_name or profile.last_name):
        return " ".join(part for part in (profile.first_name, profile.last_name) if part)
    return user.email


def dump_project(project, methodology_label=None):
    lead = project.project_lead
    return {
        "id": project.id,
        "code": project.code,
        "name": project.name,
        "client": project.client.name if project.client else None,
        "clientId": project.client_id,
        "system": project.system_name,
        "description": project.description,
        "methodologyVersionId": project.methodology_version_id,
        # From the selected version only - projects.methodology_version has a DB default
        # ('v1.0') even when no version has been picked yet.
        "methodologyVersion": methodology_label if project.methodology_version_id else None,
        "leadId": project.project_lead_id,
        "leadName": user_display_name(lead) if lead else None,
        "status": project.status,        # DRAFT, ACTIVE, CLOSED
        "progress": project.progress,    # NOT_STARTED, IN_PROGRESS, ON_HOLD, COMPLETED
        "createdBy": project.created_by,
        "createdAt": project.created_at.isoformat() if project.created_at else None,
        "updatedAt": project.updated_at.isoformat() if project.updated_at else None,
    }


def dump_member(member):
    return {
        "id": member.id,
        "userId": member.user_id,
        "name": user_display_name(member.user),
        "email": member.user.email,
        "role": member.project_role,
        "addedAt": member.added_at.isoformat() if member.added_at else None,
    }
