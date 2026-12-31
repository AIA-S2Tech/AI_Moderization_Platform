// Certified Knowledge Repository – library (S3-60, Certified p1).
// Read-only list of the current certified versions: no upload and no approval here. An item
// appears once its exact version is certified in the Working Artifact Repository (Certified p3).
// RepositoryPanel reads CERTIFIED_REPOSITORY_CONFIG; the rows come from services/certified.service.js.

import { CAPABILITY_OPTIONS, REPOSITORY_CONFIG, REPOSITORY_KEYS } from "./repositories";

export const CERTIFIED_LIBRARY_TEXT = {
  heading: "Certified Knowledge Repository",
  subtitle: "Current certified versions",
  footer: "Select a document to open its read-only viewer.",
};

// Rows carry labels, so the area filter options are labels too ("All methodology areas").
export const CERTIFIED_REPOSITORY_CONFIG = {
  ...REPOSITORY_CONFIG[REPOSITORY_KEYS.CERTIFIED],
  action: null, // read-only: no upload or approval on this page
  itemLabel: "documents",
  searchPlaceholder: "Search certified documents...",
  searchFields: ["name"],
  columns: [
    { key: "name", header: "Document name", sortable: true },
    { key: "area", header: "Methodology area", sortable: true },
    { key: "version", header: "Version", sortable: true },
    { key: "status", header: "Status", type: "status", sortable: true },
    { key: "open", header: "Action", type: "open", width: "110px" },
  ],
  defaultColumns: ["name", "area", "version", "status", "open"],
  defaultSort: { key: "name", direction: "asc" },
  tabs: [],
  filters: [{ key: "area", label: "methodology areas", options: CAPABILITY_OPTIONS.map((w) => w.label) }],
  rowActions: [],
  empty: { title: "No certified documents yet", message: "Documents appear here once their version is certified." },
};

// ── Certified Document Viewer (S3-67, Certified p2) ──────────────────────
// Read-only: Download and Back to library only. Approval happens in the Working Artifact
// Repository, never here.

// Certified item statuses (certified_items.status).
export const CERTIFIED_STATUS = {
  CERTIFIED: "CERTIFIED",
  DECISION_READY: "DECISION_READY",
  SUPERSEDED: "SUPERSEDED",
  WITHDRAWN: "WITHDRAWN",
};

// Superseded and withdrawn versions stay in history but are not offered for reuse (Certified p3).
export const NOT_REUSABLE_STATUSES = [CERTIFIED_STATUS.SUPERSEDED, CERTIFIED_STATUS.WITHDRAWN];

export const CERTIFIED_VIEWER_TEXT = {
  download: "Download",
  backToLibrary: "Back to library",
  infoTitle: "Certification information",
  certifiedBy: "Certified by",
  certifiedDate: "Certification date",
  approvedUse: "Approved use",
  limitations: "Limitations",
  notReusable: "This version is kept for history and is not offered for reuse.",
  notFoundTitle: "Certified document not found",
  // The two links under the certification card (S3-73) and their read-only dialogs.
  reviewHistoryLink: "View review & certification history",
  evidenceHistoryLink: "View evidence & execution history",
  reviewHistoryTitle: "Review & certification history",
  evidenceHistoryTitle: "Evidence & execution history",
  executionHistoryTitle: "Execution history",
};

// Which history dialog of the viewer is open (S3-73).
export const CERTIFIED_HISTORY_KIND = { REVIEW: "review", EVIDENCE: "evidence" };
