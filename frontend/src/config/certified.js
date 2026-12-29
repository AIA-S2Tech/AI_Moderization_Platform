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
