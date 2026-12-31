# Who may do what with evidence (S3-18).
#
# EVIDENCE_PERMISSIONS is the only place with evidence roles. Roles come from
# project_members.project_role; a user can have several, and one allowed role is enough.
# Nobody outside the project can do anything, whatever their role elsewhere.

from functools import wraps

from flask_jwt_extended import get_jwt_identity

from extensions import db
from app.core.models import Project, ProjectMember
from app.repositories.evidence_errors import error_response

EVIDENCE_PERMISSIONS = {
    "view": ("LEAD", "PRACTITIONER", "APPROVER", "SME", "CLIENT_VIEWER"),  # list, details, manifest, history
    "upload": ("LEAD", "PRACTITIONER"),
    "delete": ("LEAD", "PRACTITIONER"),
    "review": ("LEAD", "APPROVER"),
    "edit_baseline_draft": ("LEAD", "PRACTITIONER"),
    "authorize_baseline": ("LEAD",),
    "download_original": ("LEAD", "PRACTITIONER", "APPROVER"),
    # Review packet (S3-24): the exact inputs of a run. Everyone in the project except
    # client viewers - to be confirmed by the lead.
    "view_review_packet": ("LEAD", "PRACTITIONER", "APPROVER", "SME"),
    # Artifact review assignments (S3-38): the project lead assigns and cancels.
    "assign_review": ("LEAD",),
    # Review instructions, review documents and reviews of an artifact (S3-38): not client viewers.
    "view_reviews": ("LEAD", "PRACTITIONER", "APPROVER", "SME"),
    # Download any artifact version (S3-37). Client viewers can download certified versions only.
    "download_artifact": ("LEAD", "PRACTITIONER", "APPROVER", "SME"),
    # The overall review outcome of an artifact version (S3-54): the project lead.
    "record_disposition": ("LEAD",),
    # Certify a Reviewed artifact version (S3-62). Until the certification authority is decided,
    # the project lead certifies.
    "certify": ("LEAD",),
    # Send a Generated artifact to review (PATCH /artifacts/:id/status, S3-78): the roles that
    # add artifacts. Reviews themselves are assigned by the project lead ("assign_review").
    "start_review": ("LEAD", "PRACTITIONER"),
    # Run an approved workspace action (S3-78): the roles that produce artifacts, as for upload.
    "run_action": ("LEAD", "PRACTITIONER"),
    # Withdraw a certified version from reuse, with a reason (S3-68): the project lead, as for certify.
    "withdraw_certified": ("LEAD",),
    # Superseded and withdrawn certified versions are kept for authorized history (Certified p3).
    # Client viewers see current certified versions only.
    "view_certified_history": ("LEAD", "PRACTITIONER", "APPROVER", "SME"),
}

# Project roles that can be assigned an artifact review (S3-38). Client viewers cannot.
REVIEWER_ROLES = ("LEAD", "PRACTITIONER", "APPROVER", "SME")

# These roles may approve evidence they uploaded themselves.
SELF_APPROVAL_ROLES = ("LEAD",)


def _roles(project_id):
    """The signed-in user's roles in the project; empty when they are not a member."""
    members = ProjectMember.query.filter_by(project_id=project_id, user_id=int(get_jwt_identity()))
    return {member.project_role for member in members}


def has_permission(project_id, action):
    """True when the signed-in user has one of the roles allowed for the action."""
    return not _roles(project_id).isdisjoint(EVIDENCE_PERMISSIONS[action])


def can_approve_own_uploads(project_id):
    return not _roles(project_id).isdisjoint(SELF_APPROVAL_ROLES)


def evidence_permissions(project_id):
    """{ can_upload: true, can_review: false, … } for the signed-in user."""
    roles = _roles(project_id)
    return {
        f"can_{action}": not roles.isdisjoint(allowed)
        for action, allowed in EVIDENCE_PERMISSIONS.items()
        if action != "view"
    }


def require_evidence_permission(action):
    """Route decorator; goes under @jwt_required(). The route must have project_id in its URL."""
    allowed = EVIDENCE_PERMISSIONS[action]

    def decorator(view):
        @wraps(view)
        def wrapper(project_id, *args, **kwargs):
            roles = _roles(project_id)
            if not roles:
                if db.session.get(Project, project_id) is None:
                    return error_response("Project not found", 404)
                return error_response("You are not a member of this project.", 403, code="NOT_A_PROJECT_MEMBER")
            if roles.isdisjoint(allowed):
                return error_response(
                    "Your project role does not allow this action.",
                    403,
                    {"allowedRoles": list(allowed)},
                    code="ROLE_NOT_ALLOWED",
                )
            return view(project_id, *args, **kwargs)

        return wrapper

    return decorator
