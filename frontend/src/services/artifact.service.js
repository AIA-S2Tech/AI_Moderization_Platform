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

import { SIGNED_IN_REVIEWER, artifactReviewersMock, artifactsMock } from "../mocks/artifacts";
import {
  ARTIFACT_STATUS,
  ARTIFACT_STATUS_LABELS,
  DISPOSITION_OUTCOME,
  DISPOSITION_STATUS,
  INCOMPLETE_PROVENANCE_LABEL,
  NEW_VERSION_ORIGINS,
  PROVENANCE_STATUS,
  REVIEW_ASSIGNMENT_LIMITS,
  REVIEW_ASSIGNMENT_STATUS,
  REVIEW_ASSIGNMENT_STATUS_LABELS,
  getAssignBlockReason,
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

// The signed-in user (the server knows it from the access token).
const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};
const signedInId = () => String(getStoredUser()?.id ?? SIGNED_IN_REVIEWER);
const signedInName = () => {
  const user = getStoredUser();
  return `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim() || user?.email || "You";
};
// Reviewer ids as strings; the mock's "signed-in" placeholder becomes the real user id.
const reviewerKey = (id) => (id === SIGNED_IN_REVIEWER ? signedInId() : String(id));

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
 * A new version (S3-47) records how it was made (origin: CONTROLLED_REVISION or
 * MANUAL_UPLOAD) and its parent (the current version). It starts In Review again – approval
 * is never carried over – and the review can be assigned again. Refused while the artifact
 * is Escalated (same as the API).
 * @param {{ file: File, name: string, workspace: string, deliverable?: string,
 *           version: string, parentId?: number, origin?: string }} upload – workspace /
 *           deliverable are codes
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the saved row
 */
export const uploadArtifact = async (upload, projectId = PROJECT_ID) => {
  const { file, name, workspace, deliverable, version, parentId, origin = "MANUAL_UPLOAD" } = upload || {};
  if (!file) return fail("Choose a file to upload.");
  if (!name || !name.trim()) return fail("Enter an artifact name.");
  if (!workspace) return fail("Select a workspace.");
  if (!version || !version.trim()) return fail("Enter a version.");
  const project = Number(projectId);

  if (parentId) {
    const artifact = items.find((a) => a.id === Number(parentId) && a.projectId === project);
    if (!artifact) return fail("The artifact for this new version was not found.");
    if (artifact.status === ARTIFACT_STATUS.ESCALATED) {
      return fail("This artifact is escalated. The project lead has to resolve the escalation before a new version is added.");
    }
    if (!NEW_VERSION_ORIGINS.includes(origin)) return fail("Choose how this version was made.");
    if (artifact.versions.some((v) => v.version === version.trim())) {
      return fail(`Version ${version.trim()} already exists for ${artifact.displayId}.`);
    }
    const previous = artifact.version;
    // A supporting file stays Available; anything else goes to review again.
    const status = artifact.supportsId ? ARTIFACT_STATUS.AVAILABLE : ARTIFACT_STATUS.IN_REVIEW;
    // The earlier versions stay as they are; the new one becomes current.
    artifact.versions.forEach((v) => {
      v.isCurrent = false;
    });
    artifact.versions.unshift({
      version: version.trim(),
      isCurrent: true,
      origin,
      status,
      reviewSummary: null,
    });
    Object.assign(artifact, {
      name: name.trim(),
      version: version.trim(),
      status,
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
    assignments: [],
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
    supportsId: artifact.supportsId, // set for a supporting file: the artifact it supports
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

// ── Review assignments (S3-45, S3-46) ──

/**
 * Project members who may be assigned a review – for ReviewerMultiSelect.
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<{ id: string, name: string }[]>} by name
 */
export const listArtifactReviewers = async (projectId = PROJECT_ID) => {
  if (Number(projectId) !== PROJECT_ID) return respond([]);
  // The mock lets the signed-in user be a reviewer too, so an assignment can be seen in
  // My review assignments. The API returns the project's real reviewers.
  const reviewers = [...artifactReviewersMock, { id: signedInId(), name: signedInName() }];
  return respond(
    reviewers.map((r) => ({ id: String(r.id), name: r.name })).sort((a, b) => a.name.localeCompare(b.name))
  );
};

/**
 * Assign a review of the artifact's current version (Screen 3). Each reviewer gets an
 * assignment of their own and submits independently. The artifact goes to In Review.
 * Same rules as the API: see getAssignBlockReason; a reviewer already assigned to this
 * version (not cancelled) is refused; at most 20 reviewers and 10 documents.
 * @param {{ artifactId: number, version: string, reviewerIds: string[], instructions?: string,
 *           dueDate?: string, documents?: File[] }} assignment – version: the version shown
 *           (refused if a newer one was uploaded meanwhile); dueDate "YYYY-MM-DD"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated artifact (as getArtifact)
 */
export const assignReview = async (
  { artifactId, version, reviewerIds = [], instructions = "", dueDate = "", documents = [] } = {},
  projectId = PROJECT_ID
) => {
  const artifact = findItem(artifactId, projectId);
  if (!artifact) return fail("This artifact was not found in the project.");
  const blocked = getAssignBlockReason({ supportsId: artifact.supportsId, statusCode: artifact.status });
  if (blocked) return fail(blocked);
  if (version && version !== artifact.version) {
    return fail(`A newer version (${artifact.version}) has been uploaded. Reviews are assigned for the current version.`);
  }
  const ids = [...new Set(reviewerIds.map(String))];
  if (!ids.length) return fail("Select at least one reviewer.");
  if (ids.length > REVIEW_ASSIGNMENT_LIMITS.reviewers) {
    return fail(`Select at most ${REVIEW_ASSIGNMENT_LIMITS.reviewers} reviewers.`);
  }
  if (instructions.length > REVIEW_ASSIGNMENT_LIMITS.instructions) {
    return fail(`Review instructions must be ${REVIEW_ASSIGNMENT_LIMITS.instructions} characters or fewer.`);
  }
  if (documents.length > REVIEW_ASSIGNMENT_LIMITS.documents) {
    return fail(`Attach at most ${REVIEW_ASSIGNMENT_LIMITS.documents} documents.`);
  }
  const reviewers = await listArtifactReviewers(projectId);
  const unknown = ids.filter((id) => !reviewers.some((r) => r.id === id));
  if (unknown.length) return fail("Only authorized project reviewers can be assigned.");
  const taken = artifact.assignments.filter(
    (a) =>
      a.version === artifact.version &&
      a.status !== REVIEW_ASSIGNMENT_STATUS.CANCELLED &&
      ids.includes(reviewerKey(a.reviewerId))
  );
  if (taken.length) {
    const names = taken.map((a) => reviewers.find((r) => r.id === reviewerKey(a.reviewerId))?.name);
    return fail(`Already assigned to review this version: ${names.join(", ")}.`);
  }

  let nextId = Math.max(0, ...items.flatMap((a) => a.assignments.map((x) => x.id))) + 1;
  ids.forEach((id) => {
    artifact.assignments.push({
      id: nextId++,
      version: artifact.version,
      reviewerId: id,
      reviewerName: reviewers.find((r) => r.id === id).name,
      instructions: instructions.trim() || null,
      dueDate: dueDate || null,
      assignedAt: nowIso(),
      status: REVIEW_ASSIGNMENT_STATUS.ASSIGNED,
      documents: documents.map((f) => ({ name: f.name })), // stored once, shared by every reviewer
    });
  });
  artifact.status = ARTIFACT_STATUS.IN_REVIEW;
  const current = artifact.versions.find((v) => v.isCurrent);
  if (current) current.status = ARTIFACT_STATUS.IN_REVIEW;
  return getArtifact(artifact.id, projectId);
};

/**
 * The signed-in reviewer's review assignments (cancelled ones left out): open ones first,
 * earliest due date first (no due date last), then submitted, newest first – as the API.
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object[]>} rows: { id, artifactId, displayId, artifactName, version,
 *          dueDate, status (label), statusCode, isCurrentVersion }
 */
export const listMyReviewAssignments = async (projectId = PROJECT_ID) => {
  const me = signedInId();
  const isOpen = (a) => [REVIEW_ASSIGNMENT_STATUS.ASSIGNED, REVIEW_ASSIGNMENT_STATUS.IN_PROGRESS].includes(a.status);
  const rows = items
    .filter((artifact) => artifact.projectId === Number(projectId))
    .flatMap((artifact) =>
      artifact.assignments
        .filter((a) => reviewerKey(a.reviewerId) === me && a.status !== REVIEW_ASSIGNMENT_STATUS.CANCELLED)
        .map((a) => ({
          id: a.id,
          artifactId: artifact.id,
          displayId: artifact.displayId,
          artifactName: artifact.name,
          version: a.version,
          dueDate: a.dueDate,
          assignedAt: a.assignedAt,
          status: REVIEW_ASSIGNMENT_STATUS_LABELS[a.status],
          statusCode: a.status,
          // false when a newer version was uploaded since: this review is of an older one
          isCurrentVersion: a.version === artifact.version,
          isOpen: isOpen(a),
        }))
    );
  const order = (a, b) => {
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    if (!a.isOpen) return b.assignedAt.localeCompare(a.assignedAt);
    if ((a.dueDate || "9999") !== (b.dueDate || "9999")) return (a.dueDate || "9999").localeCompare(b.dueDate || "9999");
    return a.assignedAt.localeCompare(b.assignedAt);
  };
  return respond(rows.sort(order).map(({ isOpen: _open, assignedAt: _at, ...row }) => row));
};
