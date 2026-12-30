// Status → colour map used by StatusBadge (T-04).
// To add a new status, add one line here – never hard-code badge colours in pages.
//
// Each tone points at a colour group in the theme (theme/tokens/colors.js),
// which provides a soft background (bg), text colour (fg) and border.

export const STATUS_TONES = {
  success: "status.success", // green
  warning: "status.warning", // amber
  info: "status.info", // blue
  neutral: "status.neutral", // grey
  danger: "status.danger", // red
  purple: "accent.purple", // purple
  muted: "status.muted", // greyed out – not applicable (Out of Scope, Disabled, Superseded)
};

// Extra badge styles per tone (beyond colours).
export const STATUS_TONE_STYLES = {
  muted: { borderStyle: "dashed" },
};

// Keys are lower-case so lookups are case-insensitive ("In Review" = "in review").
export const STATUS_CONFIG = {
  certified: { label: "Certified", tone: "success" },
  validated: { label: "Validated", tone: "success" },
  complete: { label: "Complete", tone: "success" }, // deliverable (S2-02)
  active: { label: "Active", tone: "success" }, // scope version / project (S2-02)

  "in progress": { label: "In Progress", tone: "warning" },
  "in review": { label: "In Review", tone: "warning" },
  "pending sme": { label: "Pending SME", tone: "warning" },

  started: { label: "Started", tone: "info" },
  generated: { label: "Generated", tone: "info" },

  revised: { label: "Revised", tone: "purple" },
  "ready for certification": { label: "Ready for Certification", tone: "purple" },

  "not started": { label: "Not Started", tone: "neutral" },
  draft: { label: "Draft", tone: "neutral" }, // artifact, project, scope version

  // Dependency check – how much a missing prerequisite matters (S2-10).
  required: { label: "Required", tone: "danger" },
  recommended: { label: "Recommended", tone: "warning" },

  // Not applicable – greyed out, never confused with Not Started (S2-02).
  "out of scope": { label: "Out of Scope", tone: "muted" },
  disabled: { label: "Disabled", tone: "muted" },
  superseded: { label: "Superseded", tone: "muted" },

  // Prompt Management (S2-57). Prompt version lifecycle: Draft (above) → Published → Retired.
  published: { label: "Published", tone: "success" },
  retired: { label: "Retired", tone: "muted" },

  // Prompt applicability.
  standard: { label: "Standard", tone: "neutral" },
  "project-restricted": { label: "Project-restricted", tone: "purple" },

  // Compatible default prompt version (VersionChip marker).
  default: { label: "Default", tone: "info" },

  // Project prompt assignment.
  pinned: { label: "Pinned", tone: "success" },
  "missing eligible prompt": { label: "Missing eligible prompt", tone: "danger" }, // execution blocked
  "retired – action needed": { label: "Retired – action needed", tone: "warning" },

  // Approved action run type (S2-64).
  "test run": { label: "Test run", tone: "warning" },
  "production run": { label: "Production run", tone: "info" },

  // Run result and output disposition (S2-65). "In review" is above.
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  accepted: { label: "Accepted", tone: "success" },
  "previous output": { label: "Previous output", tone: "muted" },
  "test only": { label: "Test only", tone: "warning" },

  // Repositories v1.0 (S3-02). "In Review", "Generated", "Certified" and "Superseded" are above.
  // Evidence intake status.
  "pending review": { label: "Pending Review", tone: "warning" },
  "approved for use": { label: "Approved for Use", tone: "success" },
  "on hold": { label: "On Hold", tone: "neutral" },
  rejected: { label: "Rejected", tone: "danger" },
  // Artifact status.
  available: { label: "Available", tone: "info" },
  "revision required": { label: "Revision Required", tone: "purple" },
  escalated: { label: "Escalated", tone: "danger" }, // blocks certification
  reviewed: { label: "Reviewed", tone: "success" },
  // Reviewer recommendation / lead outcome (S3-41, S3-42). "Revision Required" and "Escalated" are above.
  accept: { label: "Accept", tone: "success" },
  escalate: { label: "Escalate", tone: "danger" },
  "incomplete provenance": { label: "Incomplete provenance", tone: "warning" }, // imported, origin unknown (S3-36)
  // Review assignment (S3-46). "In Progress" is above.
  assigned: { label: "Assigned", tone: "info" },
  submitted: { label: "Submitted", tone: "success" },
  // Certified knowledge status.
  "decision ready": { label: "Decision Ready", tone: "success" },
  withdrawn: { label: "Withdrawn", tone: "muted" }, // kept for history, never reused

  // Evidence package files (S3-07 FileManifestTree). "Failed" is above.
  extracted: { label: "Extracted", tone: "success" },
  skipped: { label: "Skipped", tone: "neutral" },
  pending: { label: "Pending", tone: "neutral" },
  excluded: { label: "Excluded", tone: "warning" }, // left out of AI use, with a reason
  // Evidence security scan / processing (S3-06, S3-08).
  quarantined: { label: "Quarantined", tone: "danger" },
  processing: { label: "Processing", tone: "info" },
  // Evidence baseline (S3-15). "Draft" and "Superseded" are above.
  authorized: { label: "Authorized", tone: "success" },
};

// Status code (database) → label shown, per repository (S3-02). RepoStatusBadge reads it,
// so a page can pass either the code ("VALIDATED") or the label ("Approved for Use").
// Codes come from s2tech_schema_v3_ADD_ONLY_extra_changes_postgresql.sql.
export const REPOSITORY_STATUSES = {
  evidence: {
    IN_REVIEW: "Pending Review",
    VALIDATED: "Approved for Use",
    ON_HOLD: "On Hold",
    REJECTED: "Rejected",
    SUPERSEDED: "Superseded",
  },
  artifacts: {
    GENERATED: "Generated",
    AVAILABLE: "Available", // supporting files
    IN_REVIEW: "In Review",
    REVISION_REQUIRED: "Revision Required",
    ESCALATED: "Escalated",
    READY_FOR_CERTIFICATION: "Reviewed",
    CERTIFIED: "Certified",
  },
  certified: {
    CERTIFIED: "Certified",
    DECISION_READY: "Decision Ready",
    SUPERSEDED: "Superseded",
    WITHDRAWN: "Withdrawn",
  },
};

// Label for a repository status code; anything else (already a label, unknown) is returned as is.
export const getRepositoryStatusLabel = (repository, status) =>
  (REPOSITORY_STATUSES[repository] || {})[status] || status;

// Unknown statuses fall back to neutral grey and show the text as given.
export const DEFAULT_STATUS_TONE = "neutral";

// Returns { label, tone } for any status string (safe for null / unknown values).
export const getStatusConfig = (status) => {
  const text = status == null ? "" : String(status).trim();
  const match = STATUS_CONFIG[text.toLowerCase()];
  return match || { label: text || "Unknown", tone: DEFAULT_STATUS_TONE };
};
