// Artifact service (S3-29) – Artifact Repository v1.0 screens.
// Mock-first: reads mocks/artifacts.js. When the artifact APIs are connected (S3-51) only
// the function bodies change – names, arguments and returned shapes stay the same.
//
// Rows carry labels for display, plus the codes:
//   { id, displayId, name, workspace, workspaceKey, deliverable, deliverableId,
//     version, status, statusCode }

import { artifactsMock } from "../mocks/artifacts";
import { ARTIFACT_STATUS_LABELS } from "../config/artifacts";
import { getDeliverable } from "../config/methodology";
import { getCapabilityLabel } from "../config/repositories";

// The current project – same rule as services/evidence.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) => new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

const toRow = (artifact) => ({
  id: artifact.id,
  displayId: artifact.displayId,
  name: artifact.name,
  workspace: getCapabilityLabel(artifact.workspace),
  workspaceKey: artifact.workspace,
  deliverable: getDeliverable(artifact.deliverable)?.name || "", // the deliverable is optional
  deliverableId: artifact.deliverable,
  version: artifact.version,
  status: ARTIFACT_STATUS_LABELS[artifact.status] || artifact.status,
  statusCode: artifact.status,
});

/**
 * Artifacts of the project. A filter that is left out (or "") shows all.
 * @param {{ workspace?: string, deliverable?: string, status?: string }} [filters] – codes:
 *        "legacyDiscovery", "system-overview", "IN_REVIEW"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object[]>} rows, see the top of this file
 */
export const listArtifacts = async ({ workspace, deliverable, status } = {}, projectId = PROJECT_ID) =>
  respond(
    artifactsMock
      .filter(
        (a) =>
          a.projectId === Number(projectId) &&
          (!workspace || a.workspace === workspace) &&
          (!deliverable || a.deliverable === deliverable) &&
          (!status || a.status === status)
      )
      .map(toRow)
  );
