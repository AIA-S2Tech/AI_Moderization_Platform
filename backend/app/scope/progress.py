# Scope-aware progress (S2-31). Used by the workspace Deliverables API and the dashboard (S2-17).
#
# A deliverable is in scope when the project's ACTIVE scope version includes it.
# Its status comes from project_deliverables (no row yet = NOT_STARTED).
# Progress counts in-scope deliverables only – out-of-scope ones are left out:
#   project   = completed in-scope deliverables ÷ in-scope deliverables, e.g. 5 / 8 = 62.5 %
#   workspace = the same, for the in-scope deliverables of that workspace
# An approved action is enabled while at least one in-scope deliverable uses it (action_scope,
# called by the workspace actions API, S2-16).
# Same rules as the frontend scope service (getProjectProgress, getWorkspaceDeliverables in
# frontend/src/services/scope.service.js).

from extensions import db
from app.core.models import Capability, CapabilityAction
from app.scope.models import Deliverable, DeliverableAction, ProjectDeliverable, ProjectScopeVersion

COMPLETE = "COMPLETE"
NOT_STARTED = "NOT_STARTED"


def active_scope(project):
    return ProjectScopeVersion.query.filter_by(project_id=project.id, status="ACTIVE").first()


def capabilities():
    """The active capabilities (workspaces) in methodology order."""
    return Capability.query.filter_by(is_active=True).order_by(Capability.sequence_no).all()


def _deliverables(project):
    rows = Deliverable.query.filter_by(methodology_version_id=project.methodology_version_id).all()
    return sorted(rows, key=lambda d: d.sort_key)


def _statuses(project):
    """{deliverable_id: status code} from project_deliverables."""
    return {row.deliverable_id: row.status for row in ProjectDeliverable.query.filter_by(project_id=project.id)}


def _in_scope_ids(project):
    active = active_scope(project)
    return active, ({d.id for d in active.deliverables} if active else set())


def project_progress(project):
    """Overall and per-workspace progress from in-scope deliverables only."""
    active, in_scope = _in_scope_ids(project)
    statuses = _statuses(project)
    deliverables = _deliverables(project)

    def is_complete(deliverable_id):
        return statuses.get(deliverable_id) == COMPLETE

    workspaces = []
    for capability in capabilities():
        ids = [d.id for d in deliverables if d.capability_id == capability.id and d.id in in_scope]
        completed = sum(1 for i in ids if is_complete(i))
        workspaces.append({
            "capability": capability.code,
            "step": capability.sequence_no,
            "name": capability.name,
            "inScope": bool(ids),
            "completed": completed,
            "total": len(ids),
            "percent": round(completed / len(ids) * 100) if ids else None,
        })

    completed = sum(1 for i in in_scope if is_complete(i))
    return {
        "scopeVersion": active.version_label if active else None,
        "completed": completed,
        "total": len(in_scope),
        "percent": round(completed / len(in_scope) * 100, 1) if in_scope else 0,
        "workspaces": workspaces,
    }


def workspace_deliverables(project, capability):
    """One workspace's deliverables: in scope (with status) or out of scope."""
    active, in_scope = _in_scope_ids(project)
    statuses = _statuses(project)

    rows = [
        {
            "id": d.code,
            "name": d.name,
            "inScope": d.id in in_scope,
            # Out of scope deliverables have no status.
            "status": statuses.get(d.id, NOT_STARTED) if d.id in in_scope else None,
        }
        for d in _deliverables(project)
        if d.capability_id == capability.id
    ]
    return {
        "capability": capability.code,
        "scopeVersion": active.version_label if active else None,
        "inScopeCount": sum(1 for r in rows if r["inScope"]),
        "total": len(rows),
        "deliverables": rows,
    }


def action_scope(project):
    """
    Which approved actions the project's active scope enables – for the workspace actions
    response (S2-16 calls this to mark each action enabled or disabled).

    Returns { action code: { "enabled": bool, "deliverables": [names] } } for every action
    that serves a deliverable, where "deliverables" are the deliverables that use the action:
      enabled  – at least one of those deliverables is in scope
      disabled – only out-of-scope deliverables use it (shown as "used by …" in the UI)
    Actions that serve no deliverable are not in the result and are never restricted:

        scope = action_scope(project)
        enabled = scope.get(action.code, {"enabled": True})["enabled"]
    """
    _, in_scope = _in_scope_ids(project)
    names = {d.id: d.name for d in _deliverables(project)}
    if not names:
        return {}

    # (deliverable id, action code) for every action that serves a deliverable
    links = (
        db.session.query(DeliverableAction.deliverable_id, CapabilityAction.code)
        .join(CapabilityAction, DeliverableAction.capability_action_id == CapabilityAction.id)
        .filter(DeliverableAction.deliverable_id.in_(names))
        .order_by(DeliverableAction.deliverable_id)
        .all()
    )
    result = {}
    for deliverable_id, code in links:
        entry = result.setdefault(code, {"enabled": False, "deliverables": []})
        entry["deliverables"].append(names[deliverable_id])
        entry["enabled"] = entry["enabled"] or deliverable_id in in_scope
    return result
