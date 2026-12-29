// Artifact service (S3-29) – Artifact Repository v1.0 screens.
//
// Library, details, upload, new version and download use Suma's artifact APIs (S3-51):
//   list / details        GET  /projects/:id/artifacts, …/artifacts/:artifactId
//   upload / new version  POST /projects/:id/artifacts, …/artifacts/:artifactId/versions (multipart)
//   download              GET  /projects/:id/artifacts/:artifactId/download
// (backend/app/repositories/artifact_routes.py, artifact_details.py, artifact_upload_routes.py)
//
// Assign review, My review assignments, the review screen and the lead's outcome still use
// the mock data (mocks/artifacts.js) until "API integration part 2" (S3-58). Those functions
// find the artifact by its display ID (AR-002), which is the same in the API and the mock.
//
// Every function is async. When it refuses, it throws an Error whose `message` is ready to show.
//
// Rows carry labels for display, search and filters, plus the codes:
//   { id, displayId, name, workspace, workspaceKey, deliverable, deliverableId,
//     version, status, statusCode, provenanceStatus, provenanceLabel, supportsId }
//   provenanceLabel is "Incomplete provenance" for an imported file of unknown origin, else "".
//   supportsId is set for a supporting file: the id of the artifact it supports.

import { SIGNED_IN_REVIEWER, artifactReviewersMock, artifactsMock } from "../mocks/artifacts";
import {
  ARTIFACT_STATUS,
  ARTIFACT_STATUS_LABELS,
  DISPOSITION_OUTCOME,
  DISPOSITION_STATUS,
  INCOMPLETE_PROVENANCE_LABEL,
  PROVENANCE_STATUS,
  RECOMMENDATION_LABELS,
  REVIEW_ASSIGNMENT_LIMITS,
  REVIEW_ASSIGNMENT_STATUS,
  REVIEW_ASSIGNMENT_STATUS_LABELS,
  getAssignBlockReason,
} from "../config/artifacts";
import { getDeliverable } from "../config/methodology";
import { getCapabilityLabel } from "../config/repositories";
import { toCapabilityCode, toWorkspaceKey } from "../utils/apiFormat";
import { ApiError, apiRequest, apiUrl, authHeaders, toApiError } from "./apiClient";

// The current project – same rule as services/evidence.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

/** The project whose artifacts these functions use – for links like /projects/1/artifacts/AR-002. */
export const getArtifactProjectId = () => PROJECT_ID;

const projectUrl = (projectId, path) => `/projects/${encodeURIComponent(projectId || PROJECT_ID)}${path}`;

const PAGE_SIZE = 100; // the API's maximum

// ── API errors (same rule as services/evidence.service.js) ────────────────

// Every reason in the API's details, e.g. { version: ["Version v1.1 already exists."] }.
const reasonsOf = (details) =>
  Object.entries(details || {})
    .filter(([key]) => key !== "allowedRoles")
    .flatMap(([, value]) => [value].flat(Infinity))
    .flatMap((value) => (value && typeof value === "object" ? reasonsOf(value) : [value]))
    .filter((value) => typeof value === "string");

// "Invalid upload" + "Version v1.1 already exists." → "Invalid upload. Version v1.1 already exists."
const withPlainMessage = (err) => {
  const main = err.serverMessage || err.message;
  const reasons = reasonsOf(err.details).filter((reason) => reason !== main);
  err.message = reasons.length ? `${main.replace(/[.\s]*$/, "")}. ${[...new Set(reasons)].join(" ")}` : main;
  return err;
};

const call = async (path) => {
  try {
    return await apiRequest(path);
  } catch (err) {
    throw withPlainMessage(err);
  }
};

// multipart/form-data (file upload); apiRequest sends JSON only.
const sendForm = async (path, form) => {
  let response;
  try {
    response = await fetch(apiUrl(path), { method: "POST", headers: authHeaders(), body: form });
  } catch {
    throw new ApiError("Could not reach the server. Please try again.", 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw withPlainMessage(toApiError(response.status, data));
  return data;
};

// ── API rows → screen rows ────────────────────────────────────────────────

// The API labels versions "v1.1"; the screens write the "v" themselves.
const plainVersion = (version) => (version ? String(version).replace(/^v/i, "") : "");

const statusLabel = (code, apiLabel) => ARTIFACT_STATUS_LABELS[code] || apiLabel || code || "";

// legacy-discovery → "Legacy Discovery" (our workspace label), else the API's name.
const workspaceOf = (row) => {
  const key = row.capability ? toWorkspaceKey(row.capability) : "";
  const label = getCapabilityLabel(key);
  return { workspaceKey: key, workspace: label && label !== key ? label : row.capabilityName || key };
};

const toRow = (row) => ({
  id: row.id,
  displayId: row.displayId,
  name: row.name,
  ...workspaceOf(row),
  deliverable: row.deliverable?.name || "", // the deliverable is optional
  deliverableId: row.deliverable?.id || "",
  version: plainVersion(row.version),
  status: statusLabel(row.status, row.statusLabel),
  statusCode: row.status,
  provenanceStatus: row.provenanceStatus,
  provenanceLabel: row.provenanceStatus === PROVENANCE_STATUS.INCOMPLETE ? INCOMPLETE_PROVENANCE_LABEL : "",
  supportsId: row.parentArtifact?.id || null,
});

// The API's traceability → the four lines of TraceabilityPanel. What was not recorded stays
// empty (shown as "—"), never guessed.
const toTraceability = (t = {}) => {
  const evidence = [
    t.evidenceBaseline && `Baseline v${plainVersion(t.evidenceBaseline.version)}`,
    (t.evidence || []).map((e) => `${e.displayId} v${plainVersion(e.version)}`).join(", "),
  ].filter(Boolean);
  return {
    // Runs have no display ID of their own; RUN-014 is the format of the design (Artifact p2).
    execution: t.run ? `RUN-${String(t.run.id).padStart(3, "0")} (${t.run.actionName})` : null,
    prompt: t.prompt ? `${t.prompt.name} ${t.prompt.version}` : null,
    evidence: evidence.length ? evidence.join(" / ") : null,
    parent: t.parent ? `${t.parent.displayId} v${plainVersion(t.parent.version)}` : null,
  };
};

const toDetails = (row) => {
  const versions = row.versions || [];
  const current = versions.find((v) => v.isCurrent) || {};
  return {
    ...toRow(row),
    // The current version's author and date (Artifact p2: "Created by … | Created …").
    createdByName: current.createdByName || row.createdByName || null,
    createdAt: current.createdAt || row.createdAt || null,
    fileName: row.file?.name || null,
    traceability: toTraceability(row.traceability),
    versions: versions.map((v) => ({
      id: v.id,
      version: plainVersion(v.version),
      isCurrent: v.isCurrent,
      origin: v.origin,
      status: v.status,
      reviewSummary: null,
    })),
    // Submitted reviewer recommendations for the current version (Record outcome dialog).
    reviews: (current.reviewHistory?.reviews || []).map((r) => ({
      id: r.id,
      reviewerName: r.reviewerName,
      recommendation: r.recommendation,
      comments: r.comments,
      submittedAt: r.submittedAt,
    })),
    // The lead's outcomes of every version, newest first.
    dispositions: versions
      .flatMap((v) =>
        (v.reviewHistory?.dispositions || []).map((d) => ({
          id: d.id,
          version: plainVersion(v.version),
          outcome: d.outcome,
          summary: d.summary,
          followUp: d.followUp,
          decidedByName: d.decidedByName,
          decidedAt: d.decidedAt,
        }))
      )
      .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))),
    supportingFiles: (row.supportingFiles || []).map((f) => ({
      id: f.id,
      displayId: f.displayId,
      name: f.name,
      version: plainVersion(f.version),
      status: statusLabel(f.status, f.statusLabel),
      statusCode: f.status,
    })),
  };
};

// ── Library, details, upload, download (API, S3-51) ───────────────────────

const fetchRows = async (projectId, query = {}) => {
  const rows = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = new URLSearchParams({ ...query, page, pageSize: PAGE_SIZE });
    const body = await call(projectUrl(projectId, `/artifacts?${params}`));
    rows.push(...body.data.map(toRow));
    totalPages = body.pagination.totalPages;
    page += 1;
  } while (page <= totalPages);
  return rows;
};

/**
 * Artifacts of the project – Screen 1, by artifact ID. A filter that is left out (or "")
 * shows all.
 * @param {{ workspace?: string, deliverable?: string, status?: string }} [filters] – codes:
 *        "legacyDiscovery", "system-overview", "IN_REVIEW"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object[]>} rows, see the top of this file
 */
export const listArtifacts = async ({ workspace, deliverable, status } = {}, projectId = PROJECT_ID) => {
  const query = {};
  if (workspace) query.capability = toCapabilityCode(workspace);
  if (deliverable) query.deliverable = deliverable;
  if (status) query.status = status;
  const rows = await fetchRows(projectId, query);
  return rows.sort((a, b) => a.displayId.localeCompare(b.displayId, undefined, { numeric: true }));
};

// "AR-002" → its record id.
const findArtifactId = async (displayId, projectId) => {
  const wanted = String(displayId).toUpperCase();
  const match = (await fetchRows(projectId, { search: wanted })).find((row) => row.displayId === wanted);
  if (!match) throw new ApiError("This artifact was not found in the project.", 404);
  return match.id;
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
  const recordId = /^\d+$/.test(String(id)) ? id : await findArtifactId(id, projectId);
  return toDetails(await call(projectUrl(projectId, `/artifacts/${recordId}`)));
};

/**
 * Upload an artifact (practitioner work or an existing output) or a new version of one
 * (parentId). The original of every earlier version is kept. Author and date are recorded
 * by the server.
 * A new version (S3-47) records how it was made (origin: CONTROLLED_REVISION or
 * MANUAL_UPLOAD); its parent is the current version. It starts In Review again – approval is
 * never carried over. The API refuses it while the artifact is Escalated.
 * @param {{ file: File, name: string, workspace: string, deliverable?: string,
 *           version: string, parentId?: number, origin?: string }} upload – workspace /
 *           deliverable are codes; name / workspace / deliverable are not sent for a version
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the saved row
 */
export const uploadArtifact = async (upload, projectId = PROJECT_ID) => {
  const { file, name, workspace, deliverable, version, parentId, origin } = upload || {};
  const form = new FormData();
  if (file) form.append("file", file);
  if (version) form.append("version", version.trim());
  let path = "/artifacts";
  if (parentId) {
    path = `/artifacts/${encodeURIComponent(parentId)}/versions`;
    if (origin) form.append("origin", origin);
  } else {
    if (name) form.append("name", name.trim());
    if (workspace) form.append("capability", toCapabilityCode(workspace));
    if (deliverable) form.append("deliverable", deliverable);
  }
  return toRow(await sendForm(projectUrl(projectId, path), form));
};

const saveFile = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Open / download the file of the current version.
 * @param {object} artifact – from getArtifact
 * @param {number|string} [projectId] – defaults to the current project
 */
export const downloadArtifactFile = async (artifact, projectId = PROJECT_ID) => {
  let response;
  try {
    response = await fetch(apiUrl(projectUrl(projectId, `/artifacts/${artifact.id}/download`)), {
      headers: authHeaders(),
    });
  } catch {
    throw new ApiError("Could not reach the server. Please try again.", 0);
  }
  if (!response.ok) {
    throw withPlainMessage(toApiError(response.status, await response.json().catch(() => null)));
  }
  saveFile(await response.blob(), artifact.fileName || `${artifact.displayId}_v${artifact.version}`);
};

// ── Mock data – review assignment, review and lead outcome (until S3-58) ──

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) => new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));
const fail = (message) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), MOCK_DELAY_MS));

// In-memory copy, so changes last until the page is reloaded.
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

// By display ID ("AR-002") – the same in the API and the mock.
const findItem = (displayId, projectId) =>
  items.find((a) => a.projectId === Number(projectId) && a.displayId === String(displayId).toUpperCase());

const mockRow = (artifact) => ({
  id: artifact.id,
  displayId: artifact.displayId,
  name: artifact.name,
  version: artifact.version,
  status: ARTIFACT_STATUS_LABELS[artifact.status] || artifact.status,
  statusCode: artifact.status,
});

// The mock artifact in the shape of getArtifact (the parts the review functions use).
const mockDetails = (artifact) => ({
  ...mockRow(artifact),
  workspace: getCapabilityLabel(artifact.workspace),
  deliverable: getDeliverable(artifact.deliverable)?.name || "",
  supportsId: artifact.supportsId,
  traceability: clone(artifact.traceability || {}),
  reviews: clone(artifact.reviews),
  dispositions: clone(artifact.dispositions),
  supportingFiles: items.filter((a) => a.supportsId === artifact.id && a.projectId === artifact.projectId).map(mockRow),
});

/**
 * The project lead records the overall outcome for the current version: Accept, Revision
 * required or Escalate. Reviewer recommendations never decide it. A summary is required
 * unless Accept. Escalate blocks acceptance and certification until resolved.
 * Mock until S3-58: the outcome is kept in the mock data only.
 * @param {{ artifactId: string, outcome: "ACCEPTED"|"REVISION_REQUIRED"|"ESCALATED",
 *           summary?: string, followUp?: string }} disposition – artifactId: display ID
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated mock artifact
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
  return respond(mockDetails(artifact));
};

// ── Review assignments (S3-45, S3-46) – mock until S3-58 ──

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
 * @param {{ artifactId: string, version: string, reviewerIds: string[], instructions?: string,
 *           dueDate?: string, documents?: File[] }} assignment – version: the version shown
 *           (refused if a newer one was uploaded meanwhile); dueDate "YYYY-MM-DD"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated mock artifact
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
  return respond(mockDetails(artifact));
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

// ── Perform & record a review (S3-50) – mock until S3-58 ──

// The signed-in reviewer's assignment for one version of an artifact (cancelled ones left out).
const findMyAssignment = (artifact, version) =>
  artifact.assignments.find(
    (a) =>
      a.version === version &&
      reviewerKey(a.reviewerId) === signedInId() &&
      a.status !== REVIEW_ASSIGNMENT_STATUS.CANCELLED
  );

const toMyReview = (artifact, assignment) => {
  const isCurrentVersion = assignment.version === artifact.version;
  const traceability = isCurrentVersion ? artifact.traceability || {} : {};
  return {
    assignmentId: assignment.id,
    displayId: artifact.displayId,
    artifactName: artifact.name,
    version: assignment.version,
    isCurrentVersion,
    fileName: isCurrentVersion ? artifact.fileName : null,
    status: REVIEW_ASSIGNMENT_STATUS_LABELS[assignment.status],
    statusCode: assignment.status,
    instructions: assignment.instructions,
    dueDate: assignment.dueDate,
    // Linked for the reviewer, read-only: what the review is about.
    materials: {
      parent: traceability.parent || null,
      supportingFiles: items.filter((a) => a.supportsId === artifact.id && a.projectId === artifact.projectId).map(mockRow),
      execution: traceability.execution || null,
      evidence: traceability.evidence || null,
      documents: clone(assignment.documents || []), // attached by the lead when assigning
    },
    // The saved draft or the submitted review; null before anything is saved.
    review: assignment.review ? clone(assignment.review) : null,
  };
};

/**
 * The signed-in reviewer's review of one artifact version – Screen 4: the assignment, the
 * linked review materials (read-only) and the draft or submitted review.
 * @param {string} artifactId – display ID, e.g. "AR-002"
 * @param {string} version – e.g. "1.1"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} { assignmentId, displayId, artifactName, version, isCurrentVersion,
 *          fileName, status, statusCode, instructions, dueDate, materials, review }
 */
export const getMyReview = async (artifactId, version, projectId = PROJECT_ID) => {
  const artifact = findItem(artifactId, projectId);
  const assignment = artifact && findMyAssignment(artifact, String(version));
  if (!assignment) return fail(`No review of ${String(artifactId).toUpperCase()} v${version} is assigned to you.`);
  return respond(toMyReview(artifact, assignment));
};

// Saves the reviewer's work on the assignment; attachments are kept by file name.
const saveReview = (artifactId, version, projectId, { comments = "", recommendation = "", attachments = [] }) => {
  const artifact = findItem(artifactId, projectId);
  const assignment = artifact && findMyAssignment(artifact, String(version));
  if (!assignment) return { error: "This review is not assigned to you." };
  if (assignment.status === REVIEW_ASSIGNMENT_STATUS.SUBMITTED) return { error: "This review has already been submitted." };
  if (recommendation && !RECOMMENDATION_LABELS[recommendation]) return { error: "Choose a recommendation." };
  const kept = assignment.review?.attachments || [];
  const added = attachments.map((f) => ({ name: f.name })).filter((f) => !kept.some((k) => k.name === f.name));
  assignment.review = {
    comments: comments.trim(),
    recommendation: recommendation || null,
    attachments: [...kept, ...added],
    savedAt: nowIso(),
    submittedAt: null,
  };
  return { artifact, assignment };
};

/**
 * Save the review as a draft (In Progress). Nothing is required; the reviewer can come back.
 * @param {{ artifactId: string, version: string, comments?: string, recommendation?: string,
 *           attachments?: File[] }} review – artifactId: display ID; recommendation: code
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the review, as getMyReview
 */
export const saveReviewDraft = async ({ artifactId, version, ...review } = {}, projectId = PROJECT_ID) => {
  const saved = saveReview(artifactId, version, projectId, review);
  if (saved.error) return fail(saved.error);
  saved.assignment.status = REVIEW_ASSIGNMENT_STATUS.IN_PROGRESS;
  return respond(toMyReview(saved.artifact, saved.assignment));
};

/**
 * Submit the review: records reviewer, time, version, comments, attachments and the
 * recommendation. A recommendation is required. After this the review is read-only; the
 * project lead records the overall outcome. The reviewer never changes the artifact itself.
 * @param {object} review – as saveReviewDraft
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the review, as getMyReview
 */
export const submitReview = async ({ artifactId, version, ...review } = {}, projectId = PROJECT_ID) => {
  if (!review.recommendation) return fail("Choose a recommendation.");
  const saved = saveReview(artifactId, version, projectId, review);
  if (saved.error) return fail(saved.error);
  const { artifact, assignment } = saved;
  assignment.status = REVIEW_ASSIGNMENT_STATUS.SUBMITTED;
  assignment.review.submittedAt = nowIso();
  // Shown to the lead in Record outcome when it is a review of the current version.
  if (assignment.version === artifact.version) {
    artifact.reviews.push({
      id: Date.now(),
      reviewerName: signedInName(),
      recommendation: assignment.review.recommendation,
      comments: assignment.review.comments,
      submittedAt: assignment.review.submittedAt,
    });
  }
  return respond(toMyReview(artifact, assignment));
};
