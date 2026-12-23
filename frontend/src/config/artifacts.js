// Artifact Repository config (S3-29) – status codes and reviewer recommendations.
// Codes are what the API stores, labels are shown. The status labels and colours live in
// config/statusConfig.js (S3-02); the AR-001 display ID format in config/repositories.js.

import { CAPABILITY_OPTIONS, REPOSITORY_CONFIG, REPOSITORY_KEYS } from "./repositories";
import { DELIVERABLES } from "./methodology";
import { REPOSITORY_STATUSES } from "./statusConfig";

// Artifact status codes (artifacts.status).
export const ARTIFACT_STATUS = {
  GENERATED: "GENERATED",
  AVAILABLE: "AVAILABLE", // supporting files
  IN_REVIEW: "IN_REVIEW",
  REVISION_REQUIRED: "REVISION_REQUIRED",
  ESCALATED: "ESCALATED", // blocks acceptance and certification
  REVIEWED: "READY_FOR_CERTIFICATION", // shown as "Reviewed"
  CERTIFIED: "CERTIFIED",
};

// { GENERATED: "Generated", …, READY_FOR_CERTIFICATION: "Reviewed", … }
export const ARTIFACT_STATUS_LABELS = REPOSITORY_STATUSES[REPOSITORY_KEYS.ARTIFACTS];

// What a reviewer recommends (artifact_reviews.decision). The project lead records the
// overall outcome separately; a recommendation never accepts the artifact by itself.
export const RECOMMENDATION = {
  REVISION_REQUIRED: "CHANGES_REQUESTED",
  ACCEPT: "APPROVED",
  ESCALATE: "ESCALATE",
};

// In the order of the design (Artifact p4): Revision required / Accept / Escalate.
export const RECOMMENDATION_LABELS = {
  [RECOMMENDATION.REVISION_REQUIRED]: "Revision required",
  [RECOMMENDATION.ACCEPT]: "Accept",
  [RECOMMENDATION.ESCALATE]: "Escalate",
};

// Provenance of the record (artifacts.provenance_status). INCOMPLETE = an imported file whose
// origin is not known: shown with a label, never filled in.
export const PROVENANCE_STATUS = {
  COMPLETE: "COMPLETE",
  INCOMPLETE: "INCOMPLETE",
};

export const INCOMPLETE_PROVENANCE_LABEL = "Incomplete provenance";

// Screen 1 texts (Artifact p1).
export const ARTIFACT_LIBRARY_TEXT = {
  heading: "Project artifacts",
  footer: "Select an artifact to open details and history. Upload supports practitioner-created work and existing outputs.",
};

// Screen 1 panel (Artifact p1): one flat, searchable library – no folders or taxonomy.
// Extends the Artifacts entry of config/repositories.js; that entry stays as it is for the
// Repositories hub and the workspace Artifacts tab.
// Rows carry labels, so the filter options are labels too ("All workspaces", "All statuses").
export const ARTIFACT_REPOSITORY_CONFIG = {
  ...REPOSITORY_CONFIG[REPOSITORY_KEYS.ARTIFACTS],
  action: null, // the page shows its own heading and the Upload artifact button
  itemLabel: "artifacts",
  searchPlaceholder: "Search name or artifact ID",
  searchFields: ["displayId", "name"],
  columns: [
    { key: "displayId", header: "ID", type: "displayId", width: "110px", sortable: true },
    { key: "name", header: "Artifact name", type: "artifactName", sortable: true },
    { key: "workspace", header: "Workspace", sortable: true },
    { key: "version", header: "Version", sortable: true },
    { key: "status", header: "Status", type: "status", sortable: true },
    { key: "deliverable", header: "Association", sortable: true },
  ],
  defaultColumns: ["displayId", "name", "workspace", "version", "status", "deliverable"],
  defaultSort: { key: "displayId", direction: "asc" },
  tabs: [],
  filters: [
    { key: "workspace", label: "workspaces", options: CAPABILITY_OPTIONS.map((w) => w.label) },
    { key: "deliverable", label: "deliverables", options: DELIVERABLES.map((d) => d.name) },
    { key: "status", label: "statuses", options: Object.values(ARTIFACT_STATUS_LABELS) },
  ],
  rowActions: [],
  empty: { title: "No artifacts yet", message: "Upload a work product or run an approved action in a workspace." },
};
