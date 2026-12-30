# Status codes and labels of the 3 repositories (S3-09) - the one place for the API.
#
# The database stores codes; the screens show labels. Each *_LABELS map is
# {code: label} and lists every code the database allows, so the models build their
# CHECK constraints from it and the APIs read the label from it.
# Source: s2tech_schema_v3_ADD_ONLY_extra_changes_postgresql.sql and the design packages
# (Evidence v1.0, Artifact v1.0, Certified Knowledge v1.2).

# ── Evidence ────────────────────────────────────────────────────────────
# Intake status. Approval means suitable and authorized for use - not that the content
# is accurate.
EVIDENCE_STATUS_LABELS = {
    "IN_REVIEW": "Pending Review",
    "VALIDATED": "Approved for Use",
    "ON_HOLD": "On Hold",
    "REJECTED": "Rejected",
    "SUPERSEDED": "Superseded",
    "PENDING_SME": "Pending SME",              # older rows only; not in the new design
}
EVIDENCE_SECURITY_LABELS = {
    "NOT_SCANNED": "Not Scanned",
    "CLEAN": "Clean",
    "QUARANTINED": "Quarantined",              # cannot be used
    "FAILED": "Scan Failed",
}
EVIDENCE_INGESTION_LABELS = {
    "NOT_STARTED": "Not Started",
    "PROCESSING": "Processing",
    "COMPLETE": "Complete",
    "PARTIAL": "Partial",
    "FAILED": "Failed",
}
# The 7 questions of the intake checklist: key in evidence_intake_reviews.checklist -> text.
# Same keys as INTAKE_CHECKLIST in frontend/src/config/evidence.js.
INTAKE_CHECKLIST = {
    "relevant": "Relevant to project and system",
    "provenance": "Source / provenance documented",
    "ai_processing_authorized": "Possession and approved AI processing authorized",
    "files_accessible": "Files accessible; ingestion limitations identified",
    "category_version": "Category and version appropriate",
    "security_checks": "Required security checks passed",
    "limitations_recorded": "Known limitations recorded",
}
INTAKE_DECISION_LABELS = {
    "APPROVED": "Approved for Use",
    "ON_HOLD": "On Hold",
    "REJECTED": "Rejected",
}
PACKAGE_FILE_STATUS_LABELS = {
    "PENDING": "Pending",
    "EXTRACTED": "Extracted",
    "FAILED": "Failed",
    "SKIPPED": "Skipped",
}
EVIDENCE_BASELINE_STATUS_LABELS = {
    "DRAFT": "Draft",
    "AUTHORIZED": "Authorized",
    "SUPERSEDED": "Superseded",
}

# ── Artifacts ───────────────────────────────────────────────────────────
ARTIFACT_STATUS_LABELS = {
    "GENERATED": "Generated",
    "AVAILABLE": "Available",                  # supporting files
    "IN_REVIEW": "In Review",
    "REVISION_REQUIRED": "Revision Required",
    "ESCALATED": "Escalated",                  # blocks certification
    "READY_FOR_CERTIFICATION": "Reviewed",     # accepted by the project lead
    "CERTIFIED": "Certified",
    # Older codes: still valid, not in the new design.
    "DRAFT": "Draft",
    "PENDING_SME": "Pending SME",
    "REVISED": "Revised",
    "REJECTED": "Rejected",
}
ARTIFACT_ORIGIN_LABELS = {
    "AI_GENERATED": "AI Generated",
    "PRACTITIONER": "Practitioner",
    "IMPORTED": "Imported",
}
ARTIFACT_PROVENANCE_LABELS = {
    "COMPLETE": "Complete",
    "INCOMPLETE": "Incomplete provenance",     # imported; what is missing is never invented
}
ARTIFACT_VERSION_ORIGIN_LABELS = {
    "ORIGINAL_GENERATION": "Original generation",
    "CONTROLLED_REVISION": "Controlled revision",
    "MANUAL_UPLOAD": "Manual upload",
    "IMPORTED": "Imported",
}
REVIEW_ASSIGNMENT_STATUS_LABELS = {
    "ASSIGNED": "Assigned",
    "IN_PROGRESS": "In Progress",              # draft review saved
    "SUBMITTED": "Submitted",
    "CANCELLED": "Cancelled",
}
REVIEW_STATUS_LABELS = {
    "DRAFT": "Draft",
    "SUBMITTED": "Submitted",
}
# What the reviewer recommends. The project lead decides separately (DISPOSITION_LABELS).
REVIEW_RECOMMENDATION_LABELS = {
    "APPROVED": "Accept",
    "CHANGES_REQUESTED": "Revision Required",
    "ESCALATE": "Escalate",
    "REJECTED": "Rejected",                    # older rows only; not in the new design
}
REVIEW_FILE_KIND_LABELS = {
    "SUPPORTING": "Supporting document",
    "ATTACHMENT": "Attachment",
    "SCORECARD": "Scorecard",
}
DISPOSITION_LABELS = {
    "ACCEPTED": "Accepted",
    "REVISION_REQUIRED": "Revision Required",
    "ESCALATED": "Escalated",
}

# ── Runs (review packet, S3-24) ─────────────────────────────────────────
# Codes from app/workspaces/models.py (action_runs, action_run_inputs).
ACTION_RUN_STATUS_LABELS = {
    "QUEUED": "Queued",
    "RUNNING": "Running",
    "COMPLETED": "Completed",
    "FAILED": "Failed",
    "CANCELLED": "Cancelled",
    "BLOCKED": "Blocked",
}
ACTION_RUN_KIND_LABELS = {
    "TEST": "Test run",                        # does not authorize production use
    "PRODUCTION": "Production run",
}
ACTION_RUN_REVIEW_STATUS_LABELS = {
    "NOT_REVIEWED": "Not Reviewed",
    "IN_REVIEW": "In Review",
    "VALIDATED": "Validated",
    "REJECTED": "Rejected",
}
RUN_INPUT_STATUS_LABELS = {
    "SUPPLIED": "Supplied",                    # sent to the AI
    "EXCLUDED": "Excluded",                    # not sent; reason recorded
    "FAILED": "Failed",                        # could not be read; reason recorded
}

# ── Certified knowledge ─────────────────────────────────────────────────
CERTIFIED_STATUS_LABELS = {
    "CERTIFIED": "Certified",
    "DECISION_READY": "Decision Ready",
    "SUPERSEDED": "Superseded",                # kept for history, not reusable
    "WITHDRAWN": "Withdrawn",                  # kept for history, not reusable
}
# Certified items still offered for reuse: the library, the viewer and run inputs (S3-68, S3-69).
CERTIFIED_CURRENT_STATUSES = ("CERTIFIED", "DECISION_READY")
