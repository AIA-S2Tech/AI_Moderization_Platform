// Evidence Repository config (T-62, Evidence Repository v1.0 since S3-01).
// One place for everything the Evidence screens share: categories, status map,
// display ID, intake checklist and the repository panel of Screen 1.
// `value` / codes are what the API stores (lookup_values, evidence_items.status), `label` is shown.

import { REPOSITORY_CONFIG, REPOSITORY_KEYS } from "./repositories";
import { REPOSITORY_STATUSES } from "./statusConfig";

// ── Evidence Repository v1.0 (S3-01) ──────────────────────────────────────
// (The T-62 type / source / classification dropdowns were replaced by the v1.0 upload
// fields in S3-06: category, source / provenance, version, known limitations.)

// The 8 categories of the design (Evidence p7). Packages are categorized, not every file.
// Codes: lookup_values category EVIDENCE_TYPE (SOURCE_CODE existed; the other 7 come
// from the v3 database script).
export const EVIDENCE_CATEGORIES = [
  { value: "SOURCE_CODE", label: "Source Code / Repository" },
  { value: "BUSINESS_REQUIREMENTS", label: "Business / Requirements Documentation" },
  { value: "ARCHITECTURE_TECHNICAL", label: "Architecture / Technical Documentation" },
  { value: "DATA_INTERFACE", label: "Data / Interface Artifacts" },
  { value: "OPERATIONS_CONFIG", label: "Operations / Batch / Configuration" },
  { value: "TEST_ASSETS", label: "Test Assets" },
  { value: "SME_KNOWLEDGE", label: "SME / Institutional Knowledge" },
  { value: "OTHER", label: "Other / Unclassified" },
];

export const getEvidenceCategoryLabel = (code) =>
  (EVIDENCE_CATEGORIES.find((c) => c.value === code) || {}).label || code || "";

// Who the evidence came from (lookup EVIDENCE_SOURCE). The upload API requires one of these;
// "Source / provenance" is the free text next to it.
export const EVIDENCE_SOURCES = [
  { value: "CLIENT", label: "Client" },
  { value: "S2TECH", label: "S2Tech" },
  { value: "THIRD_PARTY", label: "Third Party" },
];

// Intake status codes (evidence_items.status). Labels live in config/statusConfig.js.
export const EVIDENCE_STATUS = {
  PENDING_REVIEW: "IN_REVIEW",
  APPROVED_FOR_USE: "VALIDATED",
  ON_HOLD: "ON_HOLD",
  REJECTED: "REJECTED",
  SUPERSEDED: "SUPERSEDED",
};

export const EVIDENCE_STATUS_LABELS = REPOSITORY_STATUSES[REPOSITORY_KEYS.EVIDENCE];

export const getEvidenceStatusLabel = (code) => EVIDENCE_STATUS_LABELS[code] || code || "";

/**
 * Can an intake decision be recorded? Same rule as the API (evidence_rules.py): Pending
 * Review, or On Hold once the problem is resolved. Approved evidence only after its approval
 * was revoked; rejected or superseded evidence needs a new version.
 */
export const isReviewable = ({ statusCode, revokedAt }) =>
  [EVIDENCE_STATUS.PENDING_REVIEW, EVIDENCE_STATUS.ON_HOLD, "PENDING_SME"].includes(statusCode) ||
  (statusCode === EVIDENCE_STATUS.APPROVED_FOR_USE && Boolean(revokedAt));

// Intake review decisions (evidence_intake_reviews.decision). A reason is required for
// hold and reject. Approval is suitability for use, not a statement of factual accuracy.
export const INTAKE_DECISIONS = {
  APPROVED: "APPROVED",
  ON_HOLD: "ON_HOLD",
  REJECTED: "REJECTED",
};

export const DECISIONS_NEEDING_REASON = [INTAKE_DECISIONS.ON_HOLD, INTAKE_DECISIONS.REJECTED];

// Decision → the item's new intake status (same rule as the database trigger).
export const INTAKE_DECISION_STATUS = {
  [INTAKE_DECISIONS.APPROVED]: EVIDENCE_STATUS.APPROVED_FOR_USE,
  [INTAKE_DECISIONS.ON_HOLD]: EVIDENCE_STATUS.ON_HOLD,
  [INTAKE_DECISIONS.REJECTED]: EVIDENCE_STATUS.REJECTED,
};

// The 7 intake checklist items (Evidence p4). `key` is the field in the stored checklist
// answers (evidence_intake_reviews.checklist). `required`: must be ticked to Approve for use.
export const INTAKE_CHECKLIST = [
  { key: "relevant", label: "Relevant to project and system", required: true },
  { key: "provenance", label: "Source / provenance documented", required: true },
  { key: "ai_processing_authorized", label: "Possession and approved AI processing authorized", required: true },
  { key: "files_accessible", label: "Files accessible; ingestion limitations identified", required: true },
  { key: "category_version", label: "Category and version appropriate", required: true },
  { key: "security_checks", label: "Required security checks passed", required: true },
  { key: "limitations_recorded", label: "Known limitations recorded", required: true },
];

// Decision → label in the approval history (same words and colours as the statuses).
export const INTAKE_DECISION_LABELS = {
  APPROVED: "Approved for Use",
  ON_HOLD: "On Hold",
  REJECTED: "Rejected",
};

// Texts of Screen 4, Intake review (Evidence p4).
export const INTAKE_REVIEW_TEXT = {
  purpose: "Approve suitability and authorization for use, not factual accuracy.",
  reasonHint: "Record reason for hold or rejection; identify excluded files explicitly.",
};

// Security scan result (evidence_items.security_status). QUARANTINED files cannot be used.
export const SECURITY_STATUS = {
  NOT_SCANNED: "NOT_SCANNED",
  CLEAN: "CLEAN",
  QUARANTINED: "QUARANTINED",
  FAILED: "FAILED",
};

// Package processing result (evidence_items.ingestion_status). PARTIAL / FAILED are
// reported, never hidden.
export const INGESTION_STATUS = {
  NOT_STARTED: "NOT_STARTED",
  PROCESSING: "PROCESSING",
  COMPLETE: "COMPLETE",
  PARTIAL: "PARTIAL",
  FAILED: "FAILED",
};

// One file of a package manifest (evidence_package_files.extraction_status).
export const EXTRACTION_STATUS = {
  PENDING: "PENDING",
  EXTRACTED: "EXTRACTED",
  FAILED: "FAILED",
  SKIPPED: "SKIPPED",
};

// Upload rules and texts of Screen 2 (Evidence p2).
export const EVIDENCE_UPLOAD = {
  rule: "Upload does not authorize AI use - saved as Pending Review.",
  recordNote:
    "System records evidence ID, uploader, timestamp, file manifest and security / processing status. New versions retain prior originals.",
  dropTitle: "Choose files or ZIP package",
  dropHint: "Preserve original archive and internal paths.",
};

// Evidence baseline status (evidence_baselines.status). Authorized baselines never change.
export const EVIDENCE_BASELINE_STATUS = {
  DRAFT: "DRAFT",
  AUTHORIZED: "AUTHORIZED",
  SUPERSEDED: "SUPERSEDED",
};

export const EVIDENCE_BASELINE_STATUS_LABELS = {
  DRAFT: "Draft",
  AUTHORIZED: "Authorized",
  SUPERSEDED: "Superseded",
};

// Screen 5 texts (Evidence p5). Only Approved for Use items can be included in a baseline.
export const EVIDENCE_BASELINE_SELECTION = {
  INCLUDED: "Included",
  NOT_INCLUDED: "Not included",
  NOT_ELIGIBLE: "Not eligible",
};

// Screen 1 panel (Evidence p1). Extends the Evidence entry of config/repositories.js;
// that entry stays as it is for the Repositories hub and the workspace Evidence tab.
// One logical repository per project: filter, never duplicate by workspace.
export const EVIDENCE_REPOSITORY_CONFIG = {
  ...REPOSITORY_CONFIG[REPOSITORY_KEYS.EVIDENCE],
  action: null, // the page shows its own heading and buttons (Evidence baselines, Upload evidence)
  itemLabel: "evidence items",
  searchPlaceholder: "Search name or evidence ID",
  searchFields: ["displayId", "name"],
  columns: [
    { key: "displayId", header: "ID", type: "displayId", width: "110px", sortable: true },
    { key: "name", header: "Evidence item", sortable: true },
    { key: "category", header: "Category", sortable: true },
    { key: "version", header: "Version", sortable: true },
    { key: "status", header: "Intake status", type: "status", sortable: true },
  ],
  defaultColumns: ["displayId", "name", "category", "version", "status"],
  defaultSort: { key: "displayId", direction: "asc" },
  tabs: [],
  // Rows carry labels, so the options are labels too ("All categories", "All statuses").
  filters: [
    { key: "category", label: "categories", options: EVIDENCE_CATEGORIES.map((c) => c.label) },
    { key: "status", label: "statuses", options: Object.values(EVIDENCE_STATUS_LABELS) },
  ],
  rowActions: [],
  empty: { title: "No evidence yet", message: "Upload source code, documents or a source package to start." },
};
