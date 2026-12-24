// Artifact Repository mock data (S3-29, details S3-41) – used by services/artifact.service.js
// until the artifact APIs are connected (S3-51). AR-001 to AR-005 follow the design
// (Artifact p1); AR-002's details follow Artifact p2. All records are illustrative.
//   workspace        : key from config/routes.js WORKSPACE_ROUTES
//   deliverable      : id from config/methodology.js DELIVERABLES (the Association column)
//   provenanceStatus : COMPLETE, or INCOMPLETE for an imported file whose origin is unknown
//   supportsId       : for a supporting file (review notes, change log), the artifact it supports
//   versions         : newest first; origin is a VERSION_ORIGIN code, null when not recorded
//   reviews          : submitted reviewer recommendations for the current version
//   dispositions     : the project lead's recorded outcomes, newest first
//   assignments      : review assignments, one per reviewer and version (S3-45)
// Details the design does not give are null (shown as "—"), never made up.

import { ARTIFACT_STATUS, PROVENANCE_STATUS, RECOMMENDATION, REVIEW_ASSIGNMENT_STATUS } from "../config/artifacts";

const PROJECT_ID = 1; // Eligibility Modernization (mocks/scope.js)

// Stands for whoever is signed in, so "My review assignments" shows the design's example
// (Artifact p4: AR-002 v1.1) for any login. The service swaps it for the real user id.
export const SIGNED_IN_REVIEWER = "signed-in";

// Authorized reviewers of the project (the API returns { id, name }); the signed-in user is
// added by the service.
export const artifactReviewersMock = [
  { id: 11, name: "Linda Park" },
  { id: 12, name: "Ravi Menon" },
];

// Details not shown in the design: only the current version, nothing else recorded.
const basic = (version, status) => ({
  createdByName: null,
  createdAt: null,
  fileName: null,
  traceability: {},
  versions: [{ version, isCurrent: true, origin: null, status, reviewSummary: null }],
  reviews: [],
  dispositions: [],
  assignments: [],
});

export const artifactsMock = [
  {
    id: 1,
    projectId: PROJECT_ID,
    displayId: "AR-001",
    name: "System Overview",
    workspace: "legacyDiscovery",
    deliverable: "system-overview",
    version: "1.0",
    status: ARTIFACT_STATUS.REVIEWED,
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: null,
    ...basic("1.0", ARTIFACT_STATUS.REVIEWED),
  },
  {
    id: 2,
    projectId: PROJECT_ID,
    displayId: "AR-002",
    name: "Application / Component Inventory",
    workspace: "legacyDiscovery",
    deliverable: "application-component-inventory",
    version: "1.1",
    status: ARTIFACT_STATUS.IN_REVIEW,
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: null,
    // Artifact p2
    createdByName: "AI-assisted revision",
    createdAt: "2026-12-08T10:00:00Z",
    fileName: "Component_Inventory_v1.1.docx",
    traceability: {
      execution: "RUN-014 (revision)",
      prompt: "controlled revision v0.1",
      evidence: "exact input manifest / baseline",
      parent: "AR-002 v1.0",
    },
    versions: [
      {
        version: "1.1",
        isCurrent: true,
        origin: "CONTROLLED_REVISION",
        status: ARTIFACT_STATUS.IN_REVIEW,
        reviewSummary: "Verification assigned; open review",
      },
      {
        version: "1.0",
        isCurrent: false,
        origin: "ORIGINAL_GENERATION",
        status: ARTIFACT_STATUS.REVISION_REQUIRED,
        reviewSummary: "Review completed; view comments and attachments",
      },
    ],
    // Two reviewers who disagree – the lead resolves it (Artifact p3, p5).
    reviews: [
      {
        id: 1,
        reviewerName: "Linda Park",
        recommendation: RECOMMENDATION.ACCEPT,
        comments: "Approved edits verified. Confirm aggregate record count before acceptance.",
        submittedAt: "2026-12-12T09:30:00Z",
      },
      {
        id: 2,
        reviewerName: "Ravi Menon",
        recommendation: RECOMMENDATION.REVISION_REQUIRED,
        comments: "Two batch components from the JCL are missing from the inventory.",
        submittedAt: "2026-12-12T14:10:00Z",
      },
    ],
    dispositions: [],
    // Linda and Ravi have submitted (reviews above); the signed-in user's review is open
    // (Artifact p3-p4: instructions and due date from the design).
    assignments: [
      {
        id: 1,
        version: "1.1",
        reviewerId: 11,
        reviewerName: "Linda Park",
        instructions: "Verify approved edits and confirm no unintended changes.",
        dueDate: "2026-12-15",
        assignedAt: "2026-12-08T11:00:00Z",
        status: REVIEW_ASSIGNMENT_STATUS.SUBMITTED,
        documents: [],
      },
      {
        id: 2,
        version: "1.1",
        reviewerId: 12,
        reviewerName: "Ravi Menon",
        instructions: "Verify approved edits and confirm no unintended changes.",
        dueDate: "2026-12-15",
        assignedAt: "2026-12-08T11:00:00Z",
        status: REVIEW_ASSIGNMENT_STATUS.SUBMITTED,
        documents: [],
      },
      {
        id: 3,
        version: "1.1",
        reviewerId: SIGNED_IN_REVIEWER,
        reviewerName: null,
        instructions: "Verify approved edits and check for unintended changes.",
        dueDate: "2026-12-15",
        assignedAt: "2026-12-08T11:00:00Z",
        status: REVIEW_ASSIGNMENT_STATUS.ASSIGNED,
        documents: [],
      },
    ],
  },
  {
    id: 3,
    projectId: PROJECT_ID,
    displayId: "AR-003",
    name: "Inventory revision change log",
    workspace: "legacyDiscovery",
    deliverable: "application-component-inventory",
    version: "1.0",
    status: ARTIFACT_STATUS.AVAILABLE,
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: 2,
    ...basic("1.0", ARTIFACT_STATUS.AVAILABLE),
  },
  {
    id: 4,
    projectId: PROJECT_ID,
    displayId: "AR-004",
    name: "Evidence Gap Analysis",
    workspace: "legacyDiscovery",
    deliverable: "evidence-gap-analysis",
    version: "1.0",
    status: ARTIFACT_STATUS.REVISION_REQUIRED,
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: null,
    ...basic("1.0", ARTIFACT_STATUS.REVISION_REQUIRED),
  },
  {
    id: 5,
    projectId: PROJECT_ID,
    displayId: "AR-005",
    name: "Evidence Gap Analysis review notes",
    workspace: "legacyDiscovery",
    deliverable: "evidence-gap-analysis",
    version: "1.0",
    status: ARTIFACT_STATUS.AVAILABLE,
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: 4,
    ...basic("1.0", ARTIFACT_STATUS.AVAILABLE),
  },
];
