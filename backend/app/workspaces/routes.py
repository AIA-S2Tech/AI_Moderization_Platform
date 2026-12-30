# Workspace APIs (S2-16). All routes need a valid access token (Authorization: Bearer …).
#
#   GET  /api/projects/:projectId/workspaces/:capability                     one workspace: header,
#                                                                            approved actions, summary
#                                                                            stats, recent artifacts
#   GET  /api/projects/:projectId/workspaces/:capability/sme-tasks           SME tasks (?status, page, pageSize)
#   GET  /api/projects/:projectId/workspaces/:capability/issues              issues (?type, status, page, pageSize)
#   POST /api/projects/:projectId/workspaces/:capability/actions/:actionId/run
#                                                                            run an approved action → a new
#                                                                            artifact with status GENERATED
#
# :capability is the workspace code (legacy-discovery, business-rule-intelligence, …) and
# :actionId the action code (generate-system-overview, …). Values are codes (GENERATED,
# NOT_STARTED, …); labels for artifact type / status are included for display.
#
# Scope and progress use the shared scope rules (app/scope/progress.py, S2-31), the same ones
# the dashboard uses (S2-17): progress counts in-scope deliverables only, and an action is
# disabled when only out-of-scope deliverables use it. validationPercent is the workspace's
# Validation value from project_capabilities, as on the dashboard. Summary stats come from
# capability_metrics; a few are counted live (evidence items, open SME tasks, open evidence gaps).
#
# Run Action does not call an AI model yet: it records the run (action_runs) and creates
# the artifact, without a file version - the AI workflow adds the generated file later.

import logging
import re
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from sqlalchemy import func

from extensions import db
from app.core.models import Capability, CapabilityAction, Project
from app.dashboard.models import ProjectCapability
from app.repositories.evidence_versions import latest_version_ids
from app.repositories.models import (
    ARTIFACT_TYPE,
    Artifact,
    ArtifactStatusHistory,
    EvidenceItem,
    LookupValue,
    evidence_capabilities,
)
from app.repositories.status_maps import ARTIFACT_STATUS_LABELS
from app.scope.progress import action_scope, active_scope, workspace_deliverables
from app.users.models import User
from app.workspaces.models import (
    ISSUE_STATUSES,
    ISSUE_TYPES,
    OPEN_ISSUE_STATUSES,
    OPEN_SME_TASK_STATUSES,
    SME_TASK_STATUSES,
    ActionRun,
    CapabilityMetric,
    Issue,
    SmeTask,
)

workspaces_bp = Blueprint("workspaces", __name__)

RECENT_ARTIFACTS = 10
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100


def _error(message, status, details=None):
    body = {"error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


class _BadQuery(Exception):
    def __init__(self, details):
        super().__init__(details)
        self.details = details


def _load(project_id, capability_code):
    """(project, capability) or an error response."""
    project = db.session.get(Project, project_id)
    if not project:
        return None, None, _error("Project not found", 404)
    capability = Capability.query.filter_by(code=capability_code, is_active=True).first()
    if not capability:
        return None, None, _error("Workspace not found", 404)
    return project, capability, None


def _positive_int(name, default, maximum=None):
    raw = request.args.get(name)
    if raw in (None, ""):
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise _BadQuery({name: ["Must be a positive whole number."]})
    value = int(raw)
    return min(value, maximum) if maximum else value


def _code_arg(name, allowed):
    value = (request.args.get(name) or "").strip().upper()
    if value and value not in allowed:
        raise _BadQuery({name: [f"Must be one of: {', '.join(allowed)}."]})
    return value


def _page(query):
    page = _positive_int("page", 1)
    page_size = _positive_int("pageSize", DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
    total = query.order_by(None).count()
    rows = query.offset((page - 1) * page_size).limit(page_size).all()
    return {
        "data": rows,
        "pagination": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": (total + page_size - 1) // page_size,
        },
    }


def _iso(value):
    """ISO text; times in UTC (dates, e.g. due dates, stay as they are)."""
    if value is None:
        return None
    if isinstance(value, datetime) and value.tzinfo:
        value = value.astimezone(timezone.utc)
    return value.isoformat()


def _user_names(user_ids):
    ids = {i for i in user_ids if i}
    names = {}
    for user in User.query.filter(User.id.in_(ids)).all() if ids else []:
        profile = getattr(user, "profile", None)
        full = " ".join(p for p in (getattr(profile, "first_name", None), getattr(profile, "last_name", None)) if p)
        names[user.id] = full or user.email
    return names


def _camel(metric_key):
    """RULES_EXTRACTED → rulesExtracted (the stat ids in frontend config/workspaces.js)."""
    first, *rest = metric_key.lower().split("_")
    return first + "".join(word.capitalize() for word in rest)


# ── Progress, scope and stats ───────────────────────────────────────────
def _progress(project, capability):
    """Status and % from the workspace's in-scope deliverables (S2-31 rules): none complete →
    NOT_STARTED, some → IN_PROGRESS, all → COMPLETE. With an active scope that includes none
    of the workspace's deliverables → OUT_OF_SCOPE (read-only workspace, S2-34)."""
    scope = workspace_deliverables(project, capability)
    in_scope = [d for d in scope["deliverables"] if d["inScope"]]
    if scope["scopeVersion"] and not in_scope:
        return {"status": "OUT_OF_SCOPE", "percentComplete": None, "completed": 0, "total": 0}
    total = len(in_scope)
    completed = sum(1 for d in in_scope if d["status"] == "COMPLETE")
    if total and completed == total:
        status = "COMPLETE"
    elif completed:
        status = "IN_PROGRESS"
    else:
        status = "NOT_STARTED"
    return {
        "status": status,
        "percentComplete": round(completed * 100 / total) if total else None,
        "completed": completed,
        "total": total,
    }


def _disabled_actions(project):
    """{action code: [names of the deliverables that use it]} for the actions the active
    scope disables (action_scope, S2-31). Shared prerequisite actions used by an in-scope
    deliverable and actions no deliverable uses stay available. A project without an
    active scope (still being set up) has nothing disabled."""
    if not active_scope(project):
        return {}
    return {code: entry["deliverables"] for code, entry in action_scope(project).items() if not entry["enabled"]}


def _validation_percent(project, capability):
    """The workspace's Validation % (project_capabilities), the same value as the dashboard."""
    row = ProjectCapability.query.filter_by(project_id=project.id, capability_id=capability.id).first()
    return float(row.validation_pct) if row and row.validation_pct is not None else None


def _summary(project, capability):
    """{stat id: value} for the summary stats row, plus the newest as-of time."""
    summary, as_of = {}, None
    for metric in CapabilityMetric.query.filter_by(project_id=project.id, capability_id=capability.id):
        if metric.unit == "TEXT":
            value = metric.value_text
        elif metric.value_numeric is None:
            value = None
        else:
            number = metric.value_numeric
            value = int(number) if number == int(number) else float(number)
        summary[_camel(metric.metric_key)] = value
        as_of = max(as_of, metric.as_of) if as_of else metric.as_of

    # Counted live, so they are always current.
    if capability.code == "legacy-discovery":
        evidence = (
            db.session.query(EvidenceItem)
            .join(evidence_capabilities, evidence_capabilities.c.evidence_id == EvidenceItem.id)
            .filter(
                EvidenceItem.id.in_(latest_version_ids(project.id)),
                evidence_capabilities.c.capability_id == capability.id,
            )
        )
        summary["evidenceItems"] = evidence.count()
        summary["evidenceTypes"] = evidence.with_entities(func.count(func.distinct(EvidenceItem.evidence_type))).scalar()
        summary["gapsIdentified"] = _open_issues(project, capability).filter(Issue.issue_type == "EVIDENCE_GAP").count()
    if capability.code == "business-rule-intelligence":
        summary["smeTasks"] = _open_sme_tasks(project, capability).count()
    return summary, as_of


def _open_issues(project, capability):
    return Issue.query.filter(
        Issue.project_id == project.id,
        Issue.capability_id == capability.id,
        Issue.status.in_(OPEN_ISSUE_STATUSES),
    )


def _open_sme_tasks(project, capability):
    return SmeTask.query.filter(
        SmeTask.project_id == project.id,
        SmeTask.capability_id == capability.id,
        SmeTask.status.in_(OPEN_SME_TASK_STATUSES),
    )


def _dump_artifact(artifact, type_labels):
    return {
        "id": artifact.id,
        "name": artifact.name,
        "type": artifact.artifact_type,                                  # code, e.g. REPORT
        "typeLabel": type_labels.get(artifact.artifact_type, artifact.artifact_type),
        "version": artifact.current_version_label,                       # e.g. v0.1
        "status": artifact.status,                                       # code, e.g. GENERATED
        "statusLabel": ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status),
        "origin": artifact.origin,
        "updated": _iso(artifact.updated_at),
    }


def _dump_action(action, disabled):
    used_by = disabled.get(action.code)       # None = enabled
    return {
        "id": action.code,
        "label": action.name,
        "description": action.description,
        "icon": action.icon,
        "outputArtifactType": action.output_artifact_type,
        "enabled": used_by is None,
        "disabledReason": "OUT_OF_SCOPE" if used_by is not None else None,
        "usedBy": used_by or [],              # out-of-scope deliverables that use it (tooltip)
    }


# ── Workspace ───────────────────────────────────────────────────────────
@workspaces_bp.route("/<capability_code>", methods=["GET"])
@jwt_required()
def get_workspace(project_id, capability_code):
    project, capability, error = _load(project_id, capability_code)
    if error:
        return error

    artifacts = (
        Artifact.query.filter(
            Artifact.project_id == project.id,
            Artifact.capability_id == capability.id,
            Artifact.deleted_at.is_(None),
        )
        .order_by(Artifact.updated_at.desc(), Artifact.id.desc())
        .limit(RECENT_ARTIFACTS)
        .all()
    )
    type_labels = LookupValue.labels(ARTIFACT_TYPE)[ARTIFACT_TYPE]
    actions = capability.actions.filter_by(is_active=True).all()
    disabled = _disabled_actions(project)
    summary, summary_as_of = _summary(project, capability)

    return jsonify({
        "id": capability.code,
        "step": capability.sequence_no,
        "title": capability.name,
        "description": capability.description,
        "theme": capability.theme,
        **_progress(project, capability),
        "validationPercent": _validation_percent(project, capability),
        "openIssues": _open_issues(project, capability).count(),
        "openSmeTasks": _open_sme_tasks(project, capability).count(),
        "actions": [_dump_action(a, disabled) for a in actions],
        "summary": summary,
        "summaryAsOf": _iso(summary_as_of),
        "recentArtifacts": [_dump_artifact(a, type_labels) for a in artifacts],
    }), 200


# ── SME tasks & issues ──────────────────────────────────────────────────
@workspaces_bp.route("/<capability_code>/sme-tasks", methods=["GET"])
@jwt_required()
def list_sme_tasks(project_id, capability_code):
    """?status=OPEN|IN_PROGRESS|ANSWERED|CLOSED (optional), page, pageSize.
    Open tasks first (OPEN, IN_PROGRESS), then the earliest due date."""
    project, capability, error = _load(project_id, capability_code)
    if error:
        return error
    try:
        status = _code_arg("status", SME_TASK_STATUSES)
        query = SmeTask.query.filter(SmeTask.project_id == project.id, SmeTask.capability_id == capability.id)
        if status:
            query = query.filter(SmeTask.status == status)
        status_rank = db.case({"OPEN": 1, "IN_PROGRESS": 1, "ANSWERED": 2, "CLOSED": 3}, value=SmeTask.status, else_=4)
        query = query.order_by(
            status_rank, SmeTask.due_date.asc().nullslast(), SmeTask.created_at.desc(), SmeTask.id.desc()
        )
        result = _page(query)
    except _BadQuery as err:
        return _error("Invalid query parameters", 400, err.details)

    names = _user_names([t.assigned_to for t in result["data"]])
    result["data"] = [
        {
            "id": t.id,
            "title": t.title,
            "question": t.question,
            "priority": t.priority,              # LOW, MEDIUM, HIGH
            "status": t.status,                  # OPEN, IN_PROGRESS, ANSWERED, CLOSED
            "dueDate": _iso(t.due_date),
            "assignedTo": t.assigned_to,
            "assignedToName": names.get(t.assigned_to),
            "artifactId": t.artifact_id,
            "response": t.response,
            "respondedAt": _iso(t.responded_at),
            "createdAt": _iso(t.created_at),
        }
        for t in result["data"]
    ]
    return jsonify(result), 200


@workspaces_bp.route("/<capability_code>/issues", methods=["GET"])
@jwt_required()
def list_issues(project_id, capability_code):
    """?type=ISSUE|ASSUMPTION|RISK|EVIDENCE_GAP|CONFLICTING_EVIDENCE, ?status=…, page, pageSize.
    Most severe first, then newest."""
    project, capability, error = _load(project_id, capability_code)
    if error:
        return error
    try:
        issue_type = _code_arg("type", ISSUE_TYPES)
        status = _code_arg("status", ISSUE_STATUSES)
        query = Issue.query.filter(Issue.project_id == project.id, Issue.capability_id == capability.id)
        if issue_type:
            query = query.filter(Issue.issue_type == issue_type)
        if status:
            query = query.filter(Issue.status == status)
        severity_rank = db.case(
            {"CRITICAL": 1, "HIGH": 2, "MEDIUM": 3, "LOW": 4}, value=Issue.severity, else_=5
        )
        query = query.order_by(severity_rank, Issue.created_at.desc(), Issue.id.desc())
        result = _page(query)
    except _BadQuery as err:
        return _error("Invalid query parameters", 400, err.details)

    names = _user_names([i.owner_id for i in result["data"]])
    result["data"] = [
        {
            "id": i.id,
            "type": i.issue_type,
            "title": i.title,
            "description": i.description,
            "severity": i.severity,              # CRITICAL, HIGH, MEDIUM, LOW
            "status": i.status,                  # OPEN, IN_PROGRESS, RESOLVED, CLOSED
            "ownerId": i.owner_id,
            "ownerName": names.get(i.owner_id),
            "dueDate": _iso(i.due_date),
            "artifactId": i.artifact_id,
            "evidenceId": i.evidence_id,
            "resolution": i.resolution,
            "resolvedAt": _iso(i.resolved_at),
            "createdAt": _iso(i.created_at),
        }
        for i in result["data"]
    ]
    return jsonify(result), 200


# ── Run an approved action ──────────────────────────────────────────────
@workspaces_bp.route("/<capability_code>/actions/<action_code>/run", methods=["POST"])
@jwt_required()
def run_action(project_id, capability_code, action_code):
    """
    Body (optional): { "evidenceIds": [12, 15] } – evidence of this project sent to the AI.
    Records the run and creates the artifact (status GENERATED, origin AI_GENERATED).
    409 when the project scope does not include any deliverable that uses the action.
    """
    project, capability, error = _load(project_id, capability_code)
    if error:
        return error
    action = CapabilityAction.query.filter_by(capability_id=capability.id, code=action_code, is_active=True).first()
    if not action:
        return _error("Action not found", 404)

    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    evidence_ids = body.get("evidenceIds") or []
    if not isinstance(evidence_ids, list) or not all(isinstance(i, int) and not isinstance(i, bool) for i in evidence_ids):
        return _error("Invalid request", 400, {"evidenceIds": ["Must be a list of evidence ids."]})
    evidence_ids = sorted(set(evidence_ids))
    if evidence_ids:
        found = {
            row.id
            for row in EvidenceItem.query.filter(
                EvidenceItem.project_id == project.id,
                EvidenceItem.deleted_at.is_(None),
                EvidenceItem.id.in_(evidence_ids),
            )
        }
        unknown = [i for i in evidence_ids if i not in found]
        if unknown:
            return _error("Invalid request", 400, {"evidenceIds": [f"Not evidence of this project: {unknown}."]})

    if action.code in _disabled_actions(project):
        return _error("This action is not available: no deliverable in the project scope uses it.", 409)

    user_id = int(get_jwt_identity())
    now = datetime.now(timezone.utc)
    run = ActionRun(
        project_id=project.id,
        capability_action_id=action.id,
        status="COMPLETED",
        input_params={"evidenceIds": evidence_ids},
        scope_version_id=project.active_scope_version_id,     # scope in force when run
        requested_by=user_id,
        started_at=now,
        completed_at=now,
    )
    db.session.add(run)
    db.session.flush()

    artifact = Artifact(
        project_id=project.id,
        capability_id=capability.id,
        # "Generate System Overview" → "System Overview"
        name=re.sub(r"^Generate\s+", "", action.name, flags=re.IGNORECASE),
        artifact_type=action.output_artifact_type or "DOCUMENT",
        origin="AI_GENERATED",
        status="GENERATED",
        owner_id=user_id,
        action_run_id=run.id,
        created_by=user_id,
    )
    db.session.add(artifact)
    db.session.flush()
    artifact.status_history.append(
        ArtifactStatusHistory(to_status="GENERATED", comment=f"Generated by {action.name}", changed_by=user_id)
    )
    run.output_artifact_id = artifact.id
    db.session.commit()

    logging.info(
        "Action %s run %s by user %s: artifact %s for project %s", action.code, run.id, user_id, artifact.id, project.id
    )
    type_labels = LookupValue.labels(ARTIFACT_TYPE)[ARTIFACT_TYPE]
    return jsonify({
        "run": {
            "id": run.id,
            "action": action.code,
            "status": run.status,
            "requestedAt": _iso(run.requested_at),
            "completedAt": _iso(run.completed_at),
        },
        "artifact": _dump_artifact(artifact, type_labels),
    }), 201
