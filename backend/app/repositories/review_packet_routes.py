# Review packet API (S3-24) - the exact inputs of one run, read-only.
#
#   GET /api/projects/:projectId/runs/:runId/review-packet
#
# What a reviewer needs to check a run (Evidence design p6, p7, p8):
#   - the run: action, who ran it, when, scope version, prompt version and AI model
#   - the evidence baseline the run used
#   - every input recorded in action_run_inputs, with what was actually done with it:
#     Supplied (sent to the AI), Excluded (not sent, with the reason) or Failed (could not
#     be read, with the reason). Evidence, prior artifact versions, certified items,
#     output templates and parameters each come in their own list.
#   - the artifacts the run generated, with their review instructions
#
# The packet shows what was recorded at run time and never recalculates it. Evidence
# status "today" is shown next to it, so a reviewer can see that an input has since
# been superseded or revoked - the run itself does not change.
#
# Runs that did not record their evidence inputs (runs recorded before the inputs were saved,
# or runs that recorded only their certified inputs, S3-69): the packet then says
# inputsRecorded = false and lists the evidence ids the run was asked to use (input_params),
# which are NOT proof of what was supplied.
#
# Who may read it: "view_review_packet" in evidence_permissions.py.

from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required
from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from app.core.models import CapabilityAction
from app.projects.schemas import user_display_name
from app.repositories.evidence_errors import error_response as _error
from app.repositories.evidence_permissions import require_evidence_permission
from app.repositories.evidence_rules import not_eligible_reason
from app.repositories.evidence_versions import display_ids
from app.repositories.models import (
    EVIDENCE_TYPE,
    Artifact,
    ArtifactReviewAssignment,
    ArtifactVersion,
    CertifiedItem,
    EvidenceBaseline,
    EvidenceBaselineItem,
    EvidenceItem,
    EvidencePackageFile,
    LookupValue,
)
from app.repositories.status_maps import (
    ACTION_RUN_KIND_LABELS,
    ACTION_RUN_REVIEW_STATUS_LABELS,
    ACTION_RUN_STATUS_LABELS,
    ARTIFACT_STATUS_LABELS,
    CERTIFIED_STATUS_LABELS,
    EVIDENCE_BASELINE_STATUS_LABELS,
    EVIDENCE_STATUS_LABELS,
    REVIEW_ASSIGNMENT_STATUS_LABELS,
    RUN_INPUT_STATUS_LABELS,
)
from app.users.models import User
from app.workspaces.models import ActionRun

review_packet_bp = Blueprint("review_packet", __name__)


def _iso(value):
    return value.isoformat() if value else None


def _names(user_ids):
    """{user id: display name}."""
    ids = {i for i in user_ids if i}
    if not ids:
        return {}
    users = User.query.options(joinedload(User.profile)).filter(User.id.in_(ids)).all()
    return {user.id: user_display_name(user) for user in users}


def _row(sql, **params):
    """One row of a table that has no model here (prompt, template, AI model), or None."""
    return db.session.execute(db.text(sql), params).mappings().first()


def _input_status(run_input):
    return {
        "inputId": run_input.id,
        "inputStatus": run_input.input_status,                # SUPPLIED, EXCLUDED, FAILED
        "inputStatusLabel": RUN_INPUT_STATUS_LABELS[run_input.input_status],
        "reason": run_input.status_reason,                    # why excluded / failed
        "sourceReference": run_input.source_reference,
    }


def _file(file):
    if file is None:
        return None
    return {"name": file.original_name, "sizeBytes": file.size_bytes, "sha256": file.sha256}


# ── Parts of the packet ─────────────────────────────────────────────────
def _run(run, names):
    action = db.session.get(CapabilityAction, run.capability_action_id)
    scope = run.scope_version_id and _row(
        "SELECT version_label, title FROM project_scope_versions WHERE id = :id", id=run.scope_version_id
    )
    prompt = run.prompt_version_id and _row(
        "SELECT v.version_label, f.code, f.name FROM prompt_versions v"
        " JOIN prompt_families f ON f.id = v.prompt_family_id WHERE v.id = :id",
        id=run.prompt_version_id,
    )
    prompt_baseline = run.prompt_baseline_id and _row(
        "SELECT baseline_no FROM project_prompt_baselines WHERE id = :id", id=run.prompt_baseline_id
    )
    model = run.ai_model_id and _row(
        "SELECT COALESCE(display_name, model_id) AS name, provider_id FROM ai_models WHERE id = :id", id=run.ai_model_id
    )
    provider_id = run.ai_provider_id or (model["provider_id"] if model else None)
    provider = provider_id and _row("SELECT name FROM ai_providers WHERE id = :id", id=provider_id)
    return {
        "id": run.id,
        "action": action.code,
        "actionName": action.name,
        "capability": action.capability.code,
        "capabilityName": action.capability.name,
        "status": run.status,
        "statusLabel": ACTION_RUN_STATUS_LABELS[run.status],
        "runKind": run.run_kind,                              # TEST runs do not authorize production use
        "runKindLabel": ACTION_RUN_KIND_LABELS[run.run_kind],
        "errorMessage": run.error_message,
        "requestedBy": run.requested_by,
        "requestedByName": names.get(run.requested_by),
        "requestedAt": _iso(run.requested_at),
        "startedAt": _iso(run.started_at),
        "completedAt": _iso(run.completed_at),
        "parentRunId": run.parent_run_id,                     # the run this one repeats
        "rerunReason": run.rerun_reason,
        "scopeVersionId": run.scope_version_id,
        "scopeVersion": scope["version_label"] if scope else None,
        "promptVersionId": run.prompt_version_id,
        "promptVersion": prompt["version_label"] if prompt else None,
        "promptCode": prompt["code"] if prompt else None,
        "promptName": prompt["name"] if prompt else None,
        "promptBaselineId": run.prompt_baseline_id,           # prompt assignments in force when run
        "promptBaselineNo": prompt_baseline["baseline_no"] if prompt_baseline else None,
        "effectiveInstructionsHash": run.effective_instructions_hash,
        "aiModel": model["name"] if model else run.ai_model,
        "aiProvider": provider["name"] if provider else None,
        "modelSettings": run.model_settings,
        "toolsEnabled": run.tools_enabled,
        "webAccessAllowed": run.web_access_allowed,
        "reviewStatus": run.review_status,
        "reviewStatusLabel": ACTION_RUN_REVIEW_STATUS_LABELS[run.review_status],
        "reviewedBy": run.reviewed_by,
        "reviewedByName": names.get(run.reviewed_by),
        "reviewedAt": _iso(run.reviewed_at),
        "reviewNotes": run.review_notes,
    }


def _baseline(baseline, names):
    """The baseline the run used and the evidence ids in it."""
    if baseline is None:
        return None, set()
    evidence_ids = {
        row.evidence_item_id
        for row in EvidenceBaselineItem.query.filter_by(baseline_id=baseline.id).with_entities(
            EvidenceBaselineItem.evidence_item_id
        )
    }
    return {
        "id": baseline.id,
        "version": baseline.version_label,
        "status": baseline.status,
        "statusLabel": EVIDENCE_BASELINE_STATUS_LABELS[baseline.status],
        "purpose": baseline.purpose,
        "itemCount": len(evidence_ids),
        "authorizedBy": baseline.authorized_by,
        "authorizedByName": names.get(baseline.authorized_by),
        "authorizedAt": _iso(baseline.authorized_at),
    }, evidence_ids


def _evidence_inputs(run, inputs, baseline_ids):
    evidence = {
        e.id: e
        for e in EvidenceItem.query.options(joinedload(EvidenceItem.file)).filter(
            EvidenceItem.id.in_({i.evidence_item_id for i in inputs})
        )
    }
    package_files = {
        f.id: f
        for f in EvidencePackageFile.query.filter(
            EvidencePackageFile.id.in_({i.evidence_package_file_id for i in inputs if i.evidence_package_file_id})
        )
    }
    ids = display_ids(run.project_id, list(evidence))
    categories = LookupValue.labels(EVIDENCE_TYPE)[EVIDENCE_TYPE]
    rows = []
    for run_input in inputs:
        e = evidence[run_input.evidence_item_id]
        package_file = package_files.get(run_input.evidence_package_file_id)
        rows.append({
            **_input_status(run_input),
            "evidenceId": e.id,
            "displayId": ids.get(e.id, e.display_id),
            "name": e.name,
            "version": e.version_label,
            "category": e.evidence_type,
            "categoryLabel": categories.get(e.evidence_type, e.evidence_type),
            "file": _file(e.file),
            # One file of a ZIP package, when the input is that file and not the whole package.
            "packageFile": package_file and {
                "id": package_file.id,
                "path": package_file.path,
                "sizeBytes": package_file.size_bytes,
                "sha256": package_file.sha256,
                "isExcluded": package_file.is_excluded,
            },
            "inBaseline": e.id in baseline_ids if baseline_ids else None,
            # The evidence version as it is today. The run is not changed by it.
            "statusToday": e.status,
            "statusTodayLabel": EVIDENCE_STATUS_LABELS[e.status],
            "eligibleToday": not_eligible_reason(e) is None,
            "notEligibleReason": not_eligible_reason(e),
        })
    return rows


def _artifact_inputs(inputs):
    versions = {
        v.id: v
        for v in ArtifactVersion.query.options(joinedload(ArtifactVersion.artifact)).filter(
            ArtifactVersion.id.in_({i.artifact_version_id for i in inputs})
        )
    }
    rows = []
    for run_input in inputs:
        version = versions[run_input.artifact_version_id]
        rows.append({
            **_input_status(run_input),
            "artifactId": version.artifact_id,
            "displayId": version.artifact.display_id,
            "name": version.artifact.name,
            "versionId": version.id,
            "version": version.version_label,
            "file": _file(version.file),
        })
    return rows


def _certified_inputs(inputs):
    items = {
        c.id: c
        for c in CertifiedItem.query.options(joinedload(CertifiedItem.snapshot_file)).filter(
            CertifiedItem.id.in_({i.certified_item_id for i in inputs})
        )
    }
    rows = []
    for run_input in inputs:
        item = items[run_input.certified_item_id]
        rows.append({
            **_input_status(run_input),
            "certifiedItemId": item.id,
            "name": item.name,
            "version": item.version_label,
            "file": _file(item.snapshot_file),
            "statusToday": item.status,
            "statusTodayLabel": CERTIFIED_STATUS_LABELS[item.status],
        })
    return rows


def _template_inputs(inputs):
    rows = []
    for run_input in inputs:
        template = _row(
            "SELECT v.version_no, t.code, t.name FROM output_template_versions v"
            " JOIN output_templates t ON t.id = v.output_template_id WHERE v.id = :id",
            id=run_input.output_template_version_id,
        )
        rows.append({
            **_input_status(run_input),
            "templateVersionId": run_input.output_template_version_id,
            "code": template["code"] if template else None,
            "name": template["name"] if template else None,
            "version": template["version_no"] if template else None,
        })
    return rows


def _parameter_inputs(inputs):
    return [{**_input_status(i), "key": i.param_key, "value": i.param_value} for i in inputs]


def _generated_artifacts(run):
    """Artifacts the run produced (new artifacts and new versions), each with the review
    instructions given to its reviewers. Artifact review itself is a separate design."""
    artifact_ids = {
        a.id for a in Artifact.query.filter_by(action_run_id=run.id, project_id=run.project_id).with_entities(Artifact.id)
    }
    versions = ArtifactVersion.query.options(joinedload(ArtifactVersion.artifact)).filter(
        db.or_(ArtifactVersion.action_run_id == run.id, ArtifactVersion.id == run.output_artifact_version_id)
    ).all()
    artifact_ids |= {v.artifact_id for v in versions}
    if run.output_artifact_id:
        artifact_ids.add(run.output_artifact_id)

    artifacts = (
        Artifact.query.filter(Artifact.id.in_(artifact_ids), Artifact.project_id == run.project_id)
        .order_by(Artifact.code_no)
        .all()
    )
    versions_by_artifact = {}
    for v in versions:
        versions_by_artifact.setdefault(v.artifact_id, []).append(v)
    version_ids = [v.id for v in versions]
    assignments = (
        ArtifactReviewAssignment.query.options(selectinload(ArtifactReviewAssignment.reviewer))
        .filter(ArtifactReviewAssignment.artifact_version_id.in_(version_ids))
        .order_by(ArtifactReviewAssignment.assigned_at)
        .all()
        if version_ids
        else []
    )
    assignments_by_version = {}
    for a in assignments:
        assignments_by_version.setdefault(a.artifact_version_id, []).append(a)

    return [
        {
            "artifactId": artifact.id,
            "displayId": artifact.display_id,
            "name": artifact.name,
            "status": artifact.status,
            "statusLabel": ARTIFACT_STATUS_LABELS.get(artifact.status, artifact.status),
            "deleted": artifact.deleted_at is not None,
            "versions": [
                {
                    "versionId": v.id,
                    "version": v.version_label,
                    "createdAt": _iso(v.created_at),
                    "reviewInstructions": [
                        {
                            "reviewerId": a.reviewer_id,
                            "reviewerName": user_display_name(a.reviewer),
                            "instructions": a.instructions,
                            "dueDate": a.due_date.isoformat() if a.due_date else None,
                            "status": a.status,
                            "statusLabel": REVIEW_ASSIGNMENT_STATUS_LABELS[a.status],
                        }
                        for a in assignments_by_version.get(v.id, [])
                    ],
                }
                for v in versions_by_artifact.get(artifact.id, [])
            ],
        }
        for artifact in artifacts
    ]


# ── Route ───────────────────────────────────────────────────────────────
@review_packet_bp.route("/<int:run_id>/review-packet", methods=["GET"])
@jwt_required()
@require_evidence_permission("view_review_packet")
def get_review_packet(project_id, run_id):
    run = (
        ActionRun.query.options(selectinload(ActionRun.inputs))
        .filter_by(id=run_id, project_id=project_id)
        .first()
    )
    if run is None:
        return _error("Run not found", 404, code="RUN_NOT_FOUND")
    return jsonify(review_packet(run)), 200


def review_packet(run):
    """The packet of one run. Also part of the evidence and execution history of a certified
    item (S3-76)."""
    by_type = {}
    for run_input in run.inputs:
        by_type.setdefault(run_input.input_type, []).append(run_input)

    baseline_row = db.session.get(EvidenceBaseline, run.evidence_baseline_id) if run.evidence_baseline_id else None
    names = _names([run.requested_by, run.reviewed_by, baseline_row.authorized_by if baseline_row else None])
    baseline, baseline_ids = _baseline(baseline_row, names)

    counts = {status: 0 for status in RUN_INPUT_STATUS_LABELS}
    for run_input in run.inputs:
        counts[run_input.input_status] += 1

    params = run.input_params if isinstance(run.input_params, dict) else {}
    return {
        "run": _run(run, names),
        "baseline": baseline,
        # Whether the evidence the run used was recorded (a run may record just its certified
        # inputs, S3-69).
        "inputsRecorded": bool(by_type.get("EVIDENCE")),
        # Only when it was not: what the run was asked to use. Not proof of what was supplied.
        "requestedEvidenceIds": [] if by_type.get("EVIDENCE") else params.get("evidenceIds", []),
        "summary": {
            "supplied": counts["SUPPLIED"],
            "excluded": counts["EXCLUDED"],
            "failed": counts["FAILED"],
        },
        "evidence": _evidence_inputs(run, by_type.get("EVIDENCE", []), baseline_ids),
        "artifactInputs": _artifact_inputs(by_type.get("ARTIFACT_VERSION", [])),
        "certifiedInputs": _certified_inputs(by_type.get("CERTIFIED_ITEM", [])),
        "templates": _template_inputs(by_type.get("TEMPLATE_VERSION", [])),
        "parameters": _parameter_inputs(by_type.get("PARAMETER", [])),
        "generatedArtifacts": _generated_artifacts(run),
    }
