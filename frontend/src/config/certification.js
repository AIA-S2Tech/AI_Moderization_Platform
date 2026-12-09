// Options for the Add Certified Item pop-up. AddCertifiedItemModal reads them,
// so changing the ready status or the type list is a config change only.
// Type `value` is the code the API stores (lookup ARTIFACT_TYPE), `label` is shown.
export const CERTIFICATION_OPTIONS = {
  // Artifacts with this status can be certified.
  readyStatus: "Ready for Certification",
  types: [
    { value: "REPORT", label: "Report" },
    { value: "INVENTORY", label: "Inventory" },
    { value: "CATALOG", label: "Catalog" },
    { value: "DIAGRAM", label: "Diagram" },
    { value: "MATRIX", label: "Matrix" },
    { value: "TABLE", label: "Table" },
    { value: "TEST", label: "Test" },
  ],
};
