# Dashboard summary API (S2-17). Needs a valid access token.
#
#   GET /api/projects/:projectId/dashboard
#
# Everything the Project Workspace Dashboard shows, computed from the tables (nothing typed in):
#   projectContext     – context bar: client, project, system, methodology, progress, maturity
#   capabilities       – Capability Progress: one row per workspace, % complete from in-scope
#                        deliverables only (S2-31), status and validation % from project_capabilities,
#                        open issues from issues
#   progress           – overall progress: completed in-scope deliverables ÷ in-scope deliverables
#   keyMetrics         – Key Metrics from project_metrics, { metric_key: value }
#   lastUpdated        – when the key metrics were last updated (latest as_of)
#   repositories       – item count and last update of the Evidence, Artifact and Certified repositories
#   quickAccessCounts  – open SME tasks and open issues (Quick Access red counts)
#
# Status values are codes (IN_PROGRESS, CERTIFIED, …); the UI maps codes to labels.
# Times are sent in UTC.
# Keys follow the frontend dashboard service (frontend/src/services/dashboard.service.js).

from datetime import timezone

from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required

from extensions import db
from app.core.models import Project
from app.dashboard.models import ProjectCapability, ProjectMetric
from app.repositories.evidence_versions import latest_version_ids
from app.repositories.models import Artifact, CertifiedItem, EvidenceItem
from app.repositories.status_maps import CERTIFIED_CURRENT_STATUSES
from app.scope.progress import capabilities, project_progress
from app.workspaces.models import OPEN_ISSUE_STATUSES, OPEN_SME_TASK_STATUSES, Issue, SmeTask

dashboard_bp = Blueprint("dashboard", __name__)


def _error(message, status):
    return jsonify({"error": message}), status


def _utc(value):
    return value.astimezone(timezone.utc) if value else None


def _iso(value):
    return _utc(value).isoformat() if value else None


def _project_context(project):
    # maturity_stage is stored as "Discovery → Assessment"; the context bar shows the stages.
    stages = [s.strip() for s in (project.maturity_stage or "").split("→") if s.strip()]
    return {
        "client": project.client.name if project.client else None,
        "project": project.name,
        "system": project.system_name,
        "methodology": project.methodology_version,
        "status": project.progress,
        "maturity": stages,
    }


def _repository(model, project_id, *conditions):
    """{ count, lastUpdated } of one repository table."""
    count, last = (
        db.session.query(db.func.count(model.id), db.func.max(model.updated_at))
        .filter(model.project_id == project_id, *conditions)
        .one()
    )
    return {"count": count, "lastUpdated": _utc(last).date().isoformat() if last else None}


def _open_issues_by_capability(project_id):
    rows = (
        db.session.query(Issue.capability_id, db.func.count(Issue.id))
        .filter(Issue.project_id == project_id, Issue.status.in_(OPEN_ISSUE_STATUSES))
        .group_by(Issue.capability_id)
        .all()
    )
    return dict(rows)


def _capability_rows(project, progress):
    stored = {row.capability_id: row for row in ProjectCapability.query.filter_by(project_id=project.id)}
    scope = {w["capability"]: w for w in progress["workspaces"]}
    open_issues = _open_issues_by_capability(project.id)

    rows = []
    for capability in capabilities():
        row = stored.get(capability.id)
        workspace = scope[capability.code]
        rows.append({
            "capability": capability.code,
            "step": capability.sequence_no,
            "name": capability.name,
            "status": row.status if row else "NOT_STARTED",
            "inScope": workspace["inScope"],
            "completed": workspace["completed"],
            "total": workspace["total"],
            "percentComplete": workspace["percent"],          # null when out of scope
            "validationPercent": float(row.validation_pct) if row and row.validation_pct is not None else None,
            "openIssues": open_issues.get(capability.id, 0),
        })
    return rows


@dashboard_bp.route("", methods=["GET"])
@jwt_required()
def get_dashboard(project_id):
    project = db.session.get(Project, project_id)
    if not project:
        return _error("Project not found", 404)

    progress = project_progress(project)
    metrics = ProjectMetric.query.filter_by(project_id=project.id).all()

    return jsonify({
        "projectId": project.id,
        "projectContext": _project_context(project),
        "capabilities": _capability_rows(project, progress),
        "progress": {key: progress[key] for key in ("scopeVersion", "completed", "total", "percent")},
        "keyMetrics": {m.metric_key: m.value for m in metrics},
        "lastUpdated": _iso(max((m.as_of for m in metrics), default=None)),
        "repositories": {
            "evidence": _repository(EvidenceItem, project.id, EvidenceItem.id.in_(latest_version_ids(project.id))),
            "artifacts": _repository(Artifact, project.id, Artifact.deleted_at.is_(None)),
            # Current certified versions only, as in the library (S3-68).
            "certified": _repository(
                CertifiedItem, project.id, CertifiedItem.status.in_(CERTIFIED_CURRENT_STATUSES)
            ),
        },
        "quickAccessCounts": {
            "smeTasks": SmeTask.query.filter(
                SmeTask.project_id == project.id, SmeTask.status.in_(OPEN_SME_TASK_STATUSES)
            ).count(),
            "issues": Issue.query.filter(
                Issue.project_id == project.id, Issue.status.in_(OPEN_ISSUE_STATUSES)
            ).count(),
        },
    }), 200
