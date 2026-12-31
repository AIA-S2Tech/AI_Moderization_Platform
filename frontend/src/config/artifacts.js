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

// ── Screen 2: Artifact Details & History (S3-41) and lead disposition (S3-42) ──

// How a version was made (artifact_versions.origin).
export const VERSION_ORIGIN_LABELS = {
  ORIGINAL_GENERATION: "Original generation",
  CONTROLLED_REVISION: "Controlled revision",
  MANUAL_UPLOAD: "Manual upload",
  IMPORTED: "Imported",
};

// The project lead's overall outcome for one version (artifact_dispositions.outcome).
// Separate from the reviewers' recommendations: nothing is accepted automatically.
export const DISPOSITION_OUTCOME = {
  ACCEPT: "ACCEPTED",
  REVISION_REQUIRED: "REVISION_REQUIRED",
  ESCALATE: "ESCALATED",
};

// Same words as the recommendations (Artifact p4-p5).
export const DISPOSITION_OUTCOME_LABELS = {
  [DISPOSITION_OUTCOME.ACCEPT]: "Accept",
  [DISPOSITION_OUTCOME.REVISION_REQUIRED]: "Revision required",
  [DISPOSITION_OUTCOME.ESCALATE]: "Escalate",
};

// Outcome → the artifact's new status (same rule as the database trigger).
export const DISPOSITION_STATUS = {
  [DISPOSITION_OUTCOME.ACCEPT]: ARTIFACT_STATUS.REVIEWED,
  [DISPOSITION_OUTCOME.REVISION_REQUIRED]: ARTIFACT_STATUS.REVISION_REQUIRED,
  [DISPOSITION_OUTCOME.ESCALATE]: ARTIFACT_STATUS.ESCALATED,
};

// The lead records an outcome while the version is In Review – or Escalated, to resolve the
// escalation (the API then always asks how it was resolved). Not for a supporting file.
export const canRecordDisposition = (artifact) =>
  Boolean(artifact) &&
  !artifact.supportsId &&
  [ARTIFACT_STATUS.IN_REVIEW, ARTIFACT_STATUS.ESCALATED].includes(artifact.statusCode);

export const ARTIFACT_DETAILS_TEXT = {
  escalatedTitle: "Escalated – blocked pending resolution",
  escalatedMessage: "This version cannot be accepted or certified until the escalation is resolved.",
  dispositionNote:
    "Record the overall outcome for this version. Reviewer recommendations are shown for reference; nothing is accepted automatically.",
};

// Certification (S3-74, Artifact p5-p6): a separate authorization by the project lead, only
// for a Reviewed version that is not Escalated. null when it can be certified, else why not.
const NOT_CERTIFIABLE_REASON = {
  [ARTIFACT_STATUS.AVAILABLE]: "Supporting files are not certified on their own.",
  [ARTIFACT_STATUS.ESCALATED]: "This artifact is escalated. The escalation has to be resolved first.",
  [ARTIFACT_STATUS.CERTIFIED]: "This version is already certified.",
};

export const getCertifyBlockReason = (artifact) => {
  if (artifact.supportsId) return NOT_CERTIFIABLE_REASON[ARTIFACT_STATUS.AVAILABLE];
  if (artifact.statusCode === ARTIFACT_STATUS.REVIEWED) return null;
  return NOT_CERTIFIABLE_REASON[artifact.statusCode] || "Only a Reviewed version can be certified.";
};

export const CERTIFY_TEXT = {
  confirmation: (version) =>
    `Only this exact version (v${version}) becomes certified and appears in the Certified Knowledge Repository. Revisions do not inherit approval.`,
};

// ── Screen 3: Assign Professional Review (S3-45) and My Review Assignments (S3-46) ──

// One reviewer's assignment (artifact_review_assignments.status).
export const REVIEW_ASSIGNMENT_STATUS = {
  ASSIGNED: "ASSIGNED",
  IN_PROGRESS: "IN_PROGRESS", // draft review saved
  SUBMITTED: "SUBMITTED",
  CANCELLED: "CANCELLED",
};

export const REVIEW_ASSIGNMENT_STATUS_LABELS = {
  [REVIEW_ASSIGNMENT_STATUS.ASSIGNED]: "Assigned",
  [REVIEW_ASSIGNMENT_STATUS.IN_PROGRESS]: "In Progress",
  [REVIEW_ASSIGNMENT_STATUS.SUBMITTED]: "Submitted",
  [REVIEW_ASSIGNMENT_STATUS.CANCELLED]: "Cancelled",
};

// Same limits as the review assignment API (S3-38).
export const REVIEW_ASSIGNMENT_LIMITS = { reviewers: 20, instructions: 5000, documents: 10 };

// Why a review cannot be assigned – same rules and words as the API (S3-38). A review can
// be assigned while the artifact is Generated or In Review; a supporting file never.
const NOT_ASSIGNABLE_REASON = {
  [ARTIFACT_STATUS.AVAILABLE]: "Supporting files are reviewed as part of the artifact they support.",
  [ARTIFACT_STATUS.REVISION_REQUIRED]: "Revision is required: upload a new version, then assign its review.",
  [ARTIFACT_STATUS.ESCALATED]: "This artifact is escalated. The project lead has to resolve the escalation first.",
  [ARTIFACT_STATUS.REVIEWED]: "This version has already been reviewed and accepted.",
  [ARTIFACT_STATUS.CERTIFIED]: "This version is certified. Upload a new version to review changes.",
};

/** null when a review can be assigned, else the reason (artifact from getArtifact). */
export const getAssignBlockReason = (artifact) => {
  if (artifact.supportsId) return NOT_ASSIGNABLE_REASON[ARTIFACT_STATUS.AVAILABLE];
  if ([ARTIFACT_STATUS.GENERATED, ARTIFACT_STATUS.IN_REVIEW].includes(artifact.statusCode)) return null;
  return NOT_ASSIGNABLE_REASON[artifact.statusCode] || "This artifact cannot be assigned for review.";
};

// Texts of Screen 3 (Artifact p3) and the My Review Assignments list.
export const ASSIGN_REVIEW_TEXT = {
  heading: "New review assignment",
  documentsHint: "Attach checklist, scorecard or instructions",
  linkedTitle: "Automatically linked review materials",
  linkedNote:
    "Assigned artifact version, related supporting outputs, exact execution inputs and relevant evidence references. Authorized read-only access.",
};

export const MY_REVIEWS_TEXT = {
  heading: "My review assignments",
  emptyTitle: "No review assignments",
  emptyMessage: "Artifact reviews assigned to you appear here.",
};

// Texts of Screen 4: Perform & Record Review (S3-50, Artifact p4).
export const PERFORM_REVIEW_TEXT = {
  materialsTitle: "Review materials",
  attachmentsHint: "Upload review notes, checklist or completed scorecard",
  submittedNote: "This review has been submitted and can no longer be changed. The project lead records the overall outcome.",
  olderVersionNote: "A newer version has been uploaded since this review was assigned.",
};

// ── Revise flow (S3-47): how a new version was made, chosen on upload ──
// IMPORTED is only for imported artifacts, so it is not offered here.
export const NEW_VERSION_ORIGINS = ["CONTROLLED_REVISION", "MANUAL_UPLOAD"];
