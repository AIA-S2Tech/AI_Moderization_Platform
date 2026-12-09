// Dropdown options of the Upload Evidence pop-up. UploadEvidenceModal reads them,
// so adding a type, source or classification is a config change only.
// `value` is the code the API stores (lookup_values in the database), `label` is shown.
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
