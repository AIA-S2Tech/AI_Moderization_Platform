// Artifact Repository mock data (S3-29) – used by services/artifact.service.js until the
// artifact APIs are connected (S3-51). AR-001 to AR-005 follow the design (Artifact p1);
// they are illustrative.
//   workspace   : key from config/routes.js WORKSPACE_ROUTES
//   deliverable : id from config/methodology.js DELIVERABLES (the Association column)

import { ARTIFACT_STATUS } from "../config/artifacts";

const PROJECT_ID = 1; // Eligibility Modernization (mocks/scope.js)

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
  },
];
