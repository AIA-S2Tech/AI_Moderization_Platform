// Artifact service (S3-29) – Artifact Repository v1.0 screens.
// Mock-first: works on an in-memory copy of mocks/artifacts.js, so uploads last until the
// page is reloaded. When the artifact APIs are connected (S3-51) only the function bodies
// change – names, arguments and returned shapes stay the same.
//
// Every function is async and throws an Error with a plain `message` when it refuses.
//
// Rows carry labels for display, plus the codes:
//   { id, displayId, name, workspace, workspaceKey, deliverable, deliverableId,
//     version, status, statusCode, provenanceStatus, provenanceLabel }
//   provenanceLabel is "Incomplete provenance" for an imported file of unknown origin, else "".

import { artifactsMock } from "../mocks/artifacts";
import {
  ARTIFACT_STATUS,
  ARTIFACT_STATUS_LABELS,
  DISPOSITION_OUTCOME,
  DISPOSITION_STATUS,
  INCOMPLETE_PROVENANCE_LABEL,
  PROVENANCE_STATUS,
} from "../config/artifacts";
import { getDeliverable } from "../config/methodology";
import { REPOSITORY_KEYS, formatDisplayId, getCapabilityLabel } from "../config/repositories";

// The current project – same rule as services/evidence.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

/** The project whose artifacts these functions use – for links like /projects/1/artifacts/AR-002. */
export const getArtifactProjectId = () => PROJECT_ID;

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) => new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));
const fail = (message) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), MOCK_DELAY_MS));

// In-memory copy so uploads made during a session stick until the page is reloaded.
const clone = (value) => JSON.parse(JSON.stringify(value));
const items = clone(artifactsMock);
const nowIso = () => new Date().toISOString();

// By record id (2) or display ID ("AR-002").
const findItem = (id, projectId) =>
  items.find(
    (a) => a.projectId === Number(projectId) && (a.id === Number(id) || a.displayId === String(id).toUpperCase())
  );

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
  provenanceStatus: artifact.provenanceStatus,
  provenanceLabel: artifact.provenanceStatus === PROVENANCE_STATUS.INCOMPLETE ? INCOMPLETE_PROVENANCE_LABEL : "",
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
    items
      .filter(
        (a) =>
          a.projectId === Number(projectId) &&
          (!workspace || a.workspace === workspace) &&
          (!deliverable || a.deliverable === deliverable) &&
          (!status || a.status === status)
      )
      .map(toRow)
  );

/**
 * Upload an artifact (practitioner work or an existing output) or a new version of one
 * (parentId). The original of every earlier version is kept. Author and date are recorded
 * by the server.
 * @param {{ file: File, name: string, workspace: string, deliverable?: string,
 *           version: string, parentId?: number }} upload – workspace / deliverable are codes
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the saved row
 */
export const uploadArtifact = async (upload, projectId = PROJECT_ID) => {
  const { file, name, workspace, deliverable, version, parentId } = upload || {};
  if (!file) return fail("Choose a file to upload.");
  if (!name || !name.trim()) return fail("Enter an artifact name.");
  if (!workspace) return fail("Select a workspace.");
  if (!version || !version.trim()) return fail("Enter a version.");
  const project = Number(projectId);

  if (parentId) {
    const artifact = items.find((a) => a.id === Number(parentId) && a.projectId === project);
    if (!artifact) return fail("The artifact for this new version was not found.");
    if (artifact.version === version.trim()) {
      return fail(`Version ${artifact.version} already exists for ${artifact.displayId}.`);
    }
    const previous = artifact.version;
    // The earlier versions stay as they are; the new one becomes current.
    artifact.versions.forEach((v) => {
      v.isCurrent = false;
    });
    artifact.versions.unshift({
      version: version.trim(),
      isCurrent: true,
      origin: "MANUAL_UPLOAD",
      status: ARTIFACT_STATUS.GENERATED,
      reviewSummary: null,
    });
    Object.assign(artifact, {
      name: name.trim(),
      version: version.trim(),
      status: ARTIFACT_STATUS.GENERATED,
      createdByName: "You",
      createdAt: nowIso(),
      fileName: file.name,
      traceability: { parent: `${artifact.displayId} v${previous}` }, // a manual upload has no run or prompt
      reviews: [],
    });
    return respond(toRow(artifact));
  }

  const projectItems = items.filter((a) => a.projectId === project);
  const nextNumber = Math.max(0, ...projectItems.map((a) => Number(a.displayId.split("-")[1]) || 0)) + 1;
  const artifact = {
    id: Math.max(0, ...items.map((a) => a.id)) + 1,
    projectId: project,
    displayId: formatDisplayId(REPOSITORY_KEYS.ARTIFACTS, nextNumber),
    name: name.trim(),
    workspace,
    deliverable: deliverable || null,
    version: version.trim(),
    status: ARTIFACT_STATUS.GENERATED,
    // Uploaded here, so the uploader and date are known (recorded by the server).
    provenanceStatus: PROVENANCE_STATUS.COMPLETE,
    supportsId: null,
    createdByName: "You",
    createdAt: nowIso(),
    fileName: file.name,
    traceability: {},
    versions: [
      { version: version.trim(), isCurrent: true, origin: "MANUAL_UPLOAD", status: ARTIFACT_STATUS.GENERATED, reviewSummary: null },
    ],
    reviews: [],
    dispositions: [],
  };
  items.push(artifact);
  return respond(toRow(artifact));
};

/**
 * One artifact with its current version, all versions (newest first), traceability,
 * submitted reviewer recommendations, the lead's recorded outcomes and the supporting files
 * linked to it – Screen 2.
 * @param {number|string} id – record id or display ID, e.g. "AR-002"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the row (see the top of this file) plus createdByName, createdAt,
 *          fileName, traceability, versions, reviews, dispositions, supportingFiles (rows)
 */
export const getArtifact = async (id, projectId = PROJECT_ID) => {
  const artifact = findItem(id, projectId);
  if (!artifact) return fail("This artifact was not found in the project.");
  return respond({
    ...toRow(artifact),
    createdByName: artifact.createdByName,
    createdAt: artifact.createdAt,
    fileName: artifact.fileName,
    traceability: clone(artifact.traceability || {}),
    versions: clone(artifact.versions),
    reviews: clone(artifact.reviews),
    dispositions: clone(artifact.dispositions),
    supportingFiles: items.filter((a) => a.supportsId === artifact.id && a.projectId === artifact.projectId).map(toRow),
  });
};

/**
 * The project lead records the overall outcome for the current version: Accept, Revision
 * required or Escalate. Reviewer recommendations never decide it. A summary is required
 * unless Accept. Escalate blocks acceptance and certification until resolved.
 * @param {{ artifactId: number, outcome: "ACCEPTED"|"REVISION_REQUIRED"|"ESCALATED",
 *           summary?: string, followUp?: string }} disposition
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated artifact (as getArtifact)
 */
export const recordDisposition = async ({ artifactId, outcome, summary = "", followUp = "" } = {}, projectId = PROJECT_ID) => {
  const artifact = findItem(artifactId, projectId);
  if (!artifact) return fail("This artifact was not found in the project.");
  if (!DISPOSITION_STATUS[outcome]) return fail("Choose an outcome.");
  if (outcome !== DISPOSITION_OUTCOME.ACCEPT && !summary.trim()) {
    return fail("Enter a summary of how the review findings were resolved.");
  }
  if (artifact.status !== ARTIFACT_STATUS.IN_REVIEW) {
    return fail(`Only an artifact In Review can get a review outcome; ${artifact.displayId} is ${ARTIFACT_STATUS_LABELS[artifact.status]}.`);
  }
  const status = DISPOSITION_STATUS[outcome];
  artifact.status = status;
  const current = artifact.versions.find((v) => v.isCurrent);
  if (current) current.status = status;
  artifact.dispositions.unshift({
    id: Date.now(),
    version: artifact.version,
    outcome,
    summary: summary.trim() || null,
    followUp: followUp.trim() || null,
    decidedByName: "You",
    decidedAt: nowIso(),
  });
  return getArtifact(artifact.id, projectId);
};

/**
 * Open / download the file of the current version. The mock has no stored files, so it
 * explains that instead; the real download comes with the artifact APIs (S3-51).
 * @param {object} artifact – from getArtifact
 */
export const downloadArtifactFile = async (artifact) =>
  fail(`The file of ${artifact.displayId} v${artifact.version} is stored on the server; download works once the artifact API is connected.`);
