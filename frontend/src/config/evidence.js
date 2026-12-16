// Evidence Repository config (T-62, Evidence Repository v1.0 since S3-01).
// One place for everything the Evidence screens share: categories, status map,
// display ID, intake checklist and the repository panel of Screen 1.
// `value` / codes are what the API stores (lookup_values, evidence_items.status), `label` is shown.

import { REPOSITORY_CONFIG, REPOSITORY_KEYS } from "./repositories";
import { REPOSITORY_STATUSES } from "./statusConfig";

// Dropdown options of the Upload Evidence pop-up (T-62). UploadEvidenceModal reads them,
// so adding a type, source or classification is a config change only.
export const EVIDENCE_OPTIONS = {
  types: [
    { value: "SOURCE_CODE", label: "Source Code" },
    { value: "DOCUMENT", label: "Document" },
    { value: "ARCHITECTURE", label: "Architecture" },
    { value: "REQUIREMENTS", label: "Requirements" },
    { value: "DATA_MODEL", label: "Data Model" },
    { value: "PROCEDURE", label: "Procedure" },
    { value: "INTERFACE", label: "Interface" },
    { value: "TEST", label: "Test" },
    { value: "POLICY", label: "Policy" },
    { value: "MEETING_NOTES", label: "Meeting Notes" },
  ],
  sources: [
    { value: "CLIENT", label: "Client" },
    { value: "S2TECH", label: "S2Tech" },
    { value: "THIRD_PARTY", label: "Third Party" },
  ],
  classifications: [
    { value: "CONFIDENTIAL", label: "Confidential" },
    { value: "INTERNAL", label: "Internal" },
    { value: "PUBLIC", label: "Public" },
  ],
};

// ── Evidence Repository v1.0 (S3-01) ──────────────────────────────────────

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
// answers (evidence_intake_reviews.checklist).
export const INTAKE_CHECKLIST = [
  { key: "relevant", label: "Relevant to project and system" },
  { key: "provenance", label: "Source / provenance documented" },
  { key: "ai_processing_authorized", label: "Possession and approved AI processing authorized" },
  { key: "files_accessible", label: "Files accessible; ingestion limitations identified" },
  { key: "category_version", label: "Category and version appropriate" },
  { key: "security_checks", label: "Required security checks passed" },
  { key: "limitations_recorded", label: "Known limitations recorded" },
];

// Evidence baseline status (evidence_baselines.status). Authorized baselines never change.
export const EVIDENCE_BASELINE_STATUS = {
  DRAFT: "DRAFT",
  AUTHORIZED: "AUTHORIZED",
  SUPERSEDED: "SUPERSEDED",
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
