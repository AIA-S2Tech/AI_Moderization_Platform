# Artifact details: versions, review history, supporting files and traceability (S3-32).
#
# Read-only. Everything shown is what was recorded: a missing run, prompt, baseline or parent
# is null and is never guessed (Artifact design p2, p6). The full input list of a run, with
# exclusions and failures, is the review packet of that run.

from sqlalchemy.orm import joinedload, selectinload

from extensions import db
from app.core.models import CapabilityAction
from app.projects.schemas import user_display_name
from app.repositories.evidence_versions import display_ids
from app.repositories.models import (
    Artifact,
    ArtifactDisposition,
    ArtifactReview,
    ArtifactReviewAssignment,
    ArtifactReviewFile,
    ArtifactVersion,
    EvidenceBaseline,
    EvidenceItem,
)
from app.repositories.status_maps import (
    ARTIFACT_PROVENANCE_LABELS,
    ARTIFACT_STATUS_LABELS,
    ARTIFACT_VERSION_ORIGIN_LABELS,
    DISPOSITION_LABELS,
    EVIDENCE_BASELINE_STATUS_LABELS,
    REVIEW_ASSIGNMENT_STATUS_LABELS,
    REVIEW_FILE_KIND_LABELS,
    REVIEW_RECOMMENDATION_LABELS,
)
from app.users.models import User
from app.workspaces.models import ActionRun

# What the lead's decision makes of a version (the database does the same for the current one).
DISPOSITION_STATUS = {
    "ACCEPTED": "READY_FOR_CERTIFICATION",
    "REVISION_REQUIRED": "REVISION_REQUIRED",
    "ESCALATED": "ESCALATED",
}


def _iso(value):
    return value.isoformat() if value else None


def _names(user_ids):
    """{user id: display name}."""
    ids = {i for i in user_ids if i}
    if not ids:
        return {}
    users = User.query.options(joinedload(User.profile)).filter(User.id.in_(ids)).all()
    return {user.id: user_display_name(user) for user in users}


def _file(file):
    if file is None:
        return None
    return {
        "id": file.id,
        "name": file.original_name,
        "type": file.extension,
        "sizeBytes": file.size_bytes,
        "sha256": file.sha256,
    }


def _by_version(rows):
    grouped = {}
    for row in rows:
        grouped.setdefault(row.artifact_version_id, []).append(row)
    return grouped


# ── Versions and review history ─────────────────────────────────────────
def _version_status(artifact, version, next_version, dispositions):
    """The database keeps one status per artifact, not per version. The current version has the
    artifact's status. An earlier one has the last status recorded for it: in the history up to
    the next version, or in a later decision on that version. None when nothing was recorded."""
    if version.id == artifact.current_version_id:
        return artifact.status
    recorded = [
        (h.changed_at, h.id, h.to_status)
        for h in artifact.status_history
        if next_version and h.changed_at < next_version.created_at
    ]
    last = max(recorded, default=None)
    if dispositions and (last is None or dispositions[-1].decided_at > last[0]):
        return DISPOSITION_STATUS[dispositions[-1].outcome]
    return last[2] if last else None


def _review_files(files):
    return [{"kind": f.kind, "kindLabel": REVIEW_FILE_KIND_LABELS[f.kind], "file": _file(f.file)} for f in files]


def _review_history(assignments, reviews, dispositions, names):
    return {
        "assignments": [
            {
                "id": a.id,
                "reviewerId": a.reviewer_id,
                "reviewerName": names.get(a.reviewer_id),
                "instructions": a.instructions,
                "dueDate": a.due_date.isoformat() if a.due_date else None,
                "assignedBy": a.assigned_by,
                "assignedByName": names.get(a.assigned_by),
                "assignedAt": _iso(a.assigned_at),
                "status": a.status,
                "statusLabel": REVIEW_ASSIGNMENT_STATUS_LABELS[a.status],
                "files": _review_files(a.files),
            }
            for a in assignments
        ],
        # Submitted reviews only: a draft is private to its reviewer.
        "reviews": [
            {
                "id": r.id,
                "assignmentId": r.assignment_id,
                "reviewerId": r.reviewer_id,
                "reviewerName": names.get(r.reviewer_id),
                "recommendation": r.decision,
                "recommendationLabel": REVIEW_RECOMMENDATION_LABELS[r.decision],
                "comments": r.comments,
                "submittedAt": _iso(r.submitted_at),
                "files": _review_files(r.files),
            }
            for r in reviews
        ],
        # The project lead's decisions, separate from what the reviewers recommend.
        "dispositions": [
            {
                "id": d.id,
                "outcome": d.outcome,
                "outcomeLabel": DISPOSITION_LABELS[d.outcome],
                "summary": d.summary,
                "followUp": d.follow_up,
                "decidedBy": d.decided_by,
                "decidedByName": names.get(d.decided_by),
                "decidedAt": _iso(d.decided_at),
            }
            for d in dispositions
        ],
    }


def _versions(artifact, versions, run_ids, show_reviews):
    """All versions, newest first, each with its own review history. Without show_reviews
    (client viewers) the assignments and reviews are left out; the lead's decisions stay."""
    assignments = [] if not show_reviews else (
        ArtifactReviewAssignment.query.options(
            selectinload(ArtifactReviewAssignment.files).joinedload(ArtifactReviewFile.file)
        )
        .filter_by(artifact_id=artifact.id)
        .order_by(ArtifactReviewAssignment.assigned_at, ArtifactReviewAssignment.id)
        .all()
    )
    reviews = [] if not show_reviews else (
        ArtifactReview.query.options(selectinload(ArtifactReview.files).joinedload(ArtifactReviewFile.file))
        .filter_by(artifact_id=artifact.id, status="SUBMITTED")
        .order_by(ArtifactReview.submitted_at, ArtifactReview.id)
        .all()
    )
    dispositions = (
        ArtifactDisposition.query.filter_by(artifact_id=artifact.id)
        .order_by(ArtifactDisposition.decided_at, ArtifactDisposition.id)
        .all()
    )
    names = _names(
        [v.created_by for v in versions]
        + [user_id for a in assignments for user_id in (a.reviewer_id, a.assigned_by)]
        + [r.reviewer_id for r in reviews]
        + [d.decided_by for d in dispositions]
    )
    assignments, reviews, dispositions = _by_version(assignments), _by_version(reviews), _by_version(dispositions)

    rows = []
    for version, next_version in zip(versions, [*versions[1:], None]):
        decided = dispositions.get(version.id, [])
        status = _version_status(artifact, version, next_version, decided)
        rows.append({
            "id": version.id,
            "version": version.version_label,
            "isCurrent": version.id == artifact.current_version_id,
            "origin": version.origin,
            "originLabel": ARTIFACT_VERSION_ORIGIN_LABELS[version.origin],
            "status": status,
            "statusLabel": ARTIFACT_STATUS_LABELS[status] if status else None,
            "parent": _parent(version),
            "runId": run_ids.get(version.id),
            "changeSummary": version.change_summary,
            "file": _file(version.file),
            "createdBy": version.created_by,
            "createdByName": names.get(version.created_by),
            "createdAt": _iso(version.created_at),
            "reviewHistory": _review_history(
                assignments.get(version.id, []), reviews.get(version.id, []), decided, names
            ),
        })
    return rows[::-1]


# ── Traceability ────────────────────────────────────────────────────────
def _parent(version):
    """The version this one was revised from, e.g. AR-002 v1.0."""
    parent = version.parent_version if version else None
    if parent is None:
        return None
    return {
        "artifactId": parent.artifact_id,
        "displayId": parent.artifact.display_id,
        "name": parent.artifact.name,
        "versionId": parent.id,
        "version": parent.version_label,
    }


def _run_ids(artifact, versions):
    """{version id: id of the run that produced it}. A version without a run is left out."""
    version_ids = [v.id for v in versions]
    produced = {
        run.output_artifact_version_id: run.id
        for run in ActionRun.query.filter(
            ActionRun.project_id == artifact.project_id, ActionRun.output_artifact_version_id.in_(version_ids)
        ).order_by(ActionRun.id)
    }
    run_ids = {}
    for version in versions:
        run_id = version.action_run_id or produced.get(version.id)
        if run_id is None and version.origin == "ORIGINAL_GENERATION" and version.parent_version_id is None:
            run_id = artifact.action_run_id                   # the run that generated the artifact
        if run_id:
            run_ids[version.id] = run_id
    return run_ids


def _prompt(run):
    if run is None or run.prompt_version_id is None:
        return None
    # The prompt text is not returned here.
    row = db.session.execute(
        db.text(
            "SELECT v.version_label, f.code, f.name FROM prompt_versions v"
            " JOIN prompt_families f ON f.id = v.prompt_family_id WHERE v.id = :id"
        ),
        {"id": run.prompt_version_id},
    ).mappings().first()
    return row and {
        "versionId": run.prompt_version_id,
        "code": row["code"],
        "name": row["name"],
        "version": row["version_label"],
    }


def _baseline(run):
    baseline = db.session.get(EvidenceBaseline, run.evidence_baseline_id) if run and run.evidence_baseline_id else None
    return baseline and {
        "id": baseline.id,
        "version": baseline.version_label,
        "status": baseline.status,
        "statusLabel": EVIDENCE_BASELINE_STATUS_LABELS[baseline.status],
        "purpose": baseline.purpose,
    }


def _evidence(artifact, run):
    """(where the list comes from, evidence). RUN_INPUTS: exactly what the run was supplied.
    LINKED: evidence linked to the artifact - not proof that a run used it.
    Only evidence inputs count: a run that recorded just its certified inputs (S3-69) did not
    record its evidence, so the linked evidence is shown."""
    evidence_inputs = [i for i in (run.inputs if run else []) if i.input_type == "EVIDENCE"]
    supplied = {i.evidence_item_id for i in evidence_inputs if i.input_status == "SUPPLIED"}
    if evidence_inputs:
        source, items = "RUN_INPUTS", EvidenceItem.query.filter(EvidenceItem.id.in_(supplied)).all()
    else:
        items = artifact.evidence
        source = "LINKED" if items else None
    ids = display_ids(artifact.project_id, [e.id for e in items])
    return source, [
        {"id": e.id, "displayId": ids.get(e.id, e.display_id), "name": e.name, "version": e.version_label}
        for e in sorted(items, key=lambda e: e.id)
    ]


def _traceability(artifact, run_ids, version=None):
    """Where a version came from: the current one, unless another is given (the locked
    version of a review assignment, S3-52)."""
    version = version or artifact.current_version
    # A generated artifact without a version row yet still has its run.
    run_id = run_ids.get(version.id) if version else artifact.action_run_id
    run = db.session.get(ActionRun, run_id) if run_id else None
    action = db.session.get(CapabilityAction, run.capability_action_id) if run else None
    evidence_source, evidence = _evidence(artifact, run)
    return {
        "versionId": version.id if version else None,
        "version": version.version_label if version else artifact.current_version_label,
        "provenanceStatus": artifact.provenance_status,
        "provenanceLabel": ARTIFACT_PROVENANCE_LABELS[artifact.provenance_status],
        "provenanceNote": artifact.provenance_note,
        "run": run and {
            "id": run.id,
            "action": action.code,
            "actionName": action.name,
            "status": run.status,
            "runKind": run.run_kind,
            "requestedAt": _iso(run.requested_at),
            "completedAt": _iso(run.completed_at),
            # True: the evidence the run used was recorded, as in the review packet
            # (GET /runs/:id/review-packet). A run may record just its certified inputs (S3-69).
            "inputsRecorded": any(i.input_type == "EVIDENCE" for i in run.inputs),
        },
        "prompt": _prompt(run),
        "evidenceBaseline": _baseline(run),
        "evidenceSource": evidence_source,
        "evidence": evidence,
        "parent": _parent(version),
    }


# ── The rest of the page ────────────────────────────────────────────────
def _supporting_files(artifact, type_labels):
    """Review notes, change logs … stored as artifacts of their own that point to this one."""
    rows = (
        Artifact.query.options(joinedload(Artifact.current_version).joinedload(ArtifactVersion.file))
        .filter_by(parent_artifact_id=artifact.id, project_id=artifact.project_id, deleted_at=None)
        .order_by(Artifact.code_no)
        .all()
    )
    return [
        {
            "id": a.id,
            "displayId": a.display_id,
            "name": a.name,
            "type": a.artifact_type,
            "typeLabel": type_labels.get(a.artifact_type, a.artifact_type),
            "version": a.current_version_label,
            "status": a.status,
            "statusLabel": ARTIFACT_STATUS_LABELS[a.status],
            "file": _file(a.current_version.file) if a.current_version else None,
        }
        for a in rows
    ]


def _status_history(artifact):
    rows = sorted(artifact.status_history, key=lambda h: (h.changed_at, h.id), reverse=True)
    names = _names([h.changed_by for h in rows])
    return [
        {
            "fromStatus": h.from_status,
            "fromStatusLabel": ARTIFACT_STATUS_LABELS.get(h.from_status, h.from_status),
            "toStatus": h.to_status,
            "toStatusLabel": ARTIFACT_STATUS_LABELS.get(h.to_status, h.to_status),
            "comment": h.comment,
            "changedBy": h.changed_by,
            "changedByName": names.get(h.changed_by),
            "changedAt": _iso(h.changed_at),
        }
        for h in rows
    ]


def artifact_details(artifact, type_labels, show_reviews=True):
    """What the details page needs on top of the list row. show_reviews: False for users who
    may not see review instructions, documents and reviews (client viewers)."""
    versions = (
        ArtifactVersion.query.options(joinedload(ArtifactVersion.file))
        .filter_by(artifact_id=artifact.id)
        .order_by(ArtifactVersion.id)
        .all()
    )
    run_ids = _run_ids(artifact, versions)
    return {
        "description": artifact.description,
        "createdBy": artifact.created_by,
        "createdByName": _names([artifact.created_by]).get(artifact.created_by),
        "createdAt": _iso(artifact.created_at),
        "file": _file(artifact.current_version.file) if artifact.current_version else None,
        "versions": _versions(artifact, versions, run_ids, show_reviews),
        "supportingFiles": _supporting_files(artifact, type_labels),
        "statusHistory": _status_history(artifact),
        "traceability": _traceability(artifact, run_ids),
    }
