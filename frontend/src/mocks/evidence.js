// Evidence Repository mock data (S3-01) – used by services/evidence.service.js until
// the evidence APIs are connected. Records EV-001 to EV-004 follow the design
// (Evidence p1, p3, p5); they are illustrative.
// DB: evidence_items (display_id, status, provenance, limitations, security_status,
// ingestion_status), evidence_package_files (the manifest), evidence_intake_reviews,
// evidence_baselines / evidence_baseline_items.

const PROJECT_ID = 1; // Eligibility Modernization (mocks/scope.js)

// One manifest row per file inside a package (evidence_package_files). The path inside
// the package is kept exactly as uploaded.
const file = (path, size, extractionStatus = "EXTRACTED", extra = {}) => ({
  path,
  size,
  extractionStatus,
  isExcluded: false,
  exclusionReason: null,
  failureReason: null,
  ...extra,
});

// ProviderEnrollment.zip (Evidence p3): COBOL / programs, Copybooks, JCL, Database
// definitions, Configuration, README.md.
const providerEnrollmentFiles = (version) => [
  file("COBOL/programs/PEN0100.cbl", 48213),
  file("COBOL/programs/PEN0200.cbl", 61877),
  file("COBOL/programs/PEN0300.cbl", 39502),
  file("Copybooks/PENREC.cpy", 6120),
  file("Copybooks/PENADDR.cpy", 3988),
  file("JCL/PENDAILY.jcl", 4410),
  file("JCL/PENMONTH.jcl", 5120),
  file("Database definitions/PROVIDER.ddl", 12034),
  file("Database definitions/ENROLLMENT.ddl", 9876),
  file("Configuration/pen_batch.cfg", 2204),
  ...(version === "1.1"
    ? [
        file("Configuration/archive/PEN_OLD.bin", 220110, "SKIPPED"),
        file("Configuration/test_extract.dat", 1048576, "EXTRACTED", {
          isExcluded: true,
          exclusionReason: "Contains test data outside the project scope.",
        }),
      ]
    : []),
  file("README.md", 2875),
];

export const evidenceItemsMock = [
  {
    id: 1,
    projectId: PROJECT_ID,
    displayId: "EV-001",
    name: "Provider Enrollment source package",
    category: "SOURCE_CODE",
    version: "1.1",
    status: "VALIDATED",
    provenance: "S2Tech - synthetic test system",
    description: "COBOL programs, copybooks, JCL, database definitions and configuration.",
    limitations: "Synthetic system; completeness not established.",
    fileName: "ProviderEnrollment.zip",
    uploadedBy: "Linda Park",
    uploadedAt: "2026-12-01T09:30:00Z",
    // Every version is kept with its own manifest; v1.1 needed its own intake approval.
    versions: [
      {
        version: "1.1",
        status: "VALIDATED",
        fileName: "ProviderEnrollment.zip",
        uploadedBy: "Linda Park",
        uploadedAt: "2026-12-01T09:30:00Z",
        isCurrent: true,
        securityStatus: "CLEAN",
        ingestionStatus: "COMPLETE",
        files: providerEnrollmentFiles("1.1"),
      },
      {
        version: "1.0",
        status: "SUPERSEDED",
        fileName: "ProviderEnrollment.zip",
        uploadedBy: "Linda Park",
        uploadedAt: "2026-11-20T10:00:00Z",
        isCurrent: false,
        securityStatus: "CLEAN",
        ingestionStatus: "COMPLETE",
        files: providerEnrollmentFiles("1.0"),
      },
    ],
    reviews: [
      {
        decision: "APPROVED",
        reviewer: "Ravi Menon",
        reviewedAt: "2026-12-02T11:00:00Z",
        version: "1.1",
        reason: null,
        limitations: "Synthetic evidence; functionality may be incomplete.",
      },
    ],
  },
  {
    id: 2,
    projectId: PROJECT_ID,
    displayId: "EV-002",
    name: "Background documentation",
    category: "BUSINESS_REQUIREMENTS",
    version: "1.1",
    status: "VALIDATED",
    provenance: "Client - program office",
    description: "Program background, enrollment rules and policy summaries.",
    limitations: "",
    fileName: "Background_Documentation.pdf",
    uploadedBy: "Linda Park",
    uploadedAt: "2026-12-01T10:15:00Z",
    versions: [
      {
        version: "1.1",
        status: "VALIDATED",
        fileName: "Background_Documentation.pdf",
        uploadedBy: "Linda Park",
        uploadedAt: "2026-12-01T10:15:00Z",
        isCurrent: true,
        securityStatus: "CLEAN",
        ingestionStatus: "COMPLETE",
        files: [file("Background_Documentation.pdf", 845120)],
      },
    ],
    reviews: [
      { decision: "APPROVED", reviewer: "Ravi Menon", reviewedAt: "2026-12-02T11:05:00Z", version: "1.1", reason: null, limitations: "" },
    ],
  },
  {
    id: 3,
    projectId: PROJECT_ID,
    displayId: "EV-003",
    name: "Database definitions",
    category: "DATA_INTERFACE",
    version: "1.1",
    status: "VALIDATED",
    provenance: "Client - database team",
    description: "DDL and table definitions of the enrollment database.",
    limitations: "",
    fileName: "Database_Definitions.zip",
    uploadedBy: "Linda Park",
    uploadedAt: "2026-12-01T10:40:00Z",
    versions: [
      {
        version: "1.1",
        status: "VALIDATED",
        fileName: "Database_Definitions.zip",
        uploadedBy: "Linda Park",
        uploadedAt: "2026-12-01T10:40:00Z",
        isCurrent: true,
        securityStatus: "CLEAN",
        ingestionStatus: "COMPLETE",
        files: [
          file("ddl/PROVIDER.ddl", 12034),
          file("ddl/ENROLLMENT.ddl", 9876),
          file("ddl/CLAIM_LINK.ddl", 7340),
          file("diagrams/enrollment_erd.vsdx", 310544),
        ],
      },
    ],
    reviews: [
      { decision: "APPROVED", reviewer: "Ravi Menon", reviewedAt: "2026-12-02T11:10:00Z", version: "1.1", reason: null, limitations: "" },
    ],
  },
  {
    id: 4,
    projectId: PROJECT_ID,
    displayId: "EV-004",
    name: "Technical clarifications",
    category: "SME_KNOWLEDGE",
    version: "1.0",
    status: "IN_REVIEW",
    provenance: "SME interview notes",
    description: "Answers from the system SME on batch scheduling and edge cases.",
    limitations: "",
    fileName: "Technical_Clarifications.docx",
    uploadedBy: "Linda Park",
    uploadedAt: "2026-12-08T14:20:00Z",
    versions: [
      {
        version: "1.0",
        status: "IN_REVIEW",
        fileName: "Technical_Clarifications.docx",
        uploadedBy: "Linda Park",
        uploadedAt: "2026-12-08T14:20:00Z",
        isCurrent: true,
        securityStatus: "CLEAN",
        ingestionStatus: "COMPLETE",
        files: [file("Technical_Clarifications.docx", 58210)],
      },
    ],
    reviews: [],
  },
];

// Authorized baseline v1.1 = the approved versions of EV-001 to EV-003 (Evidence p5).
// Authorized baselines never change; a new one is created instead.
export const evidenceBaselinesMock = [
  {
    id: 1,
    projectId: PROJECT_ID,
    version: "v1.1",
    status: "AUTHORIZED",
    purpose: "Initial discovery inputs",
    items: [
      { evidenceId: 1, displayId: "EV-001", name: "Provider Enrollment source package", version: "1.1" },
      { evidenceId: 2, displayId: "EV-002", name: "Background documentation", version: "1.1" },
      { evidenceId: 3, displayId: "EV-003", name: "Database definitions", version: "1.1" },
    ],
    createdBy: "Linda Park",
    authorizedBy: "Linda Park",
    authorizedAt: "2026-12-03T09:00:00Z",
  },
];
