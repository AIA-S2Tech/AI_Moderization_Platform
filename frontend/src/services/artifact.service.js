// Artifact service (S3-29) – Artifact Repository v1.0 screens.
//
// The only way the Artifact screens get their data – Suma's artifact APIs:
//   list / details        GET  /projects/:id/artifacts, …/artifacts/:artifactId            (S3-51)
//   upload / new version  POST /projects/:id/artifacts, …/artifacts/:artifactId/versions (multipart)
//   download              GET  /projects/:id/artifacts/:artifactId/download[?versionId=]
//   reviewers / assign    GET  …/artifact-reviewers, POST …/artifacts/:artifactId/assignments (S3-58)
//   my assignments        GET  …/my-review-assignments
//   review screen         GET  …/review-assignments/:assignmentId
//   draft / submit        PUT  …/review-assignments/:assignmentId/review, POST …/review/submit
//   lead outcome          POST …/artifacts/:artifactId/dispositions
// (backend/app/repositories/artifact_*.py)
//
// Every function is async. When it refuses, it throws an Error whose `message` is ready to show.
//
// Rows carry labels for display, search and filters, plus the codes:
//   { id, displayId, name, workspace, workspaceKey, deliverable, deliverableId,
//     version, status, statusCode, provenanceStatus, provenanceLabel, supportsId }
//   provenanceLabel is "Incomplete provenance" for an imported file of unknown origin, else "".
//   supportsId is set for a supporting file: the id of the artifact it supports.

import {
  ARTIFACT_STATUS_LABELS,
  INCOMPLETE_PROVENANCE_LABEL,
  PROVENANCE_STATUS,
  REVIEW_ASSIGNMENT_STATUS_LABELS,
} from "../config/artifacts";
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

const call = async (path, options) => {
  try {
    return await apiRequest(path, options);
  } catch (err) {
    throw withPlainMessage(err);
  }
};

// multipart/form-data (file upload); apiRequest sends JSON only.
const sendForm = async (path, form, method = "POST") => {
  let response;
  try {
    response = await fetch(apiUrl(path), { method, headers: authHeaders(), body: form });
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
    versionId: current.id || null, // the current version – sent with an assignment or outcome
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

// Download an API path and save it under fileName.
const download = async (path, fileName) => {
  let response;
  try {
    response = await fetch(apiUrl(path), { headers: authHeaders() });
  } catch {
    throw new ApiError("Could not reach the server. Please try again.", 0);
  }
  if (!response.ok) {
    throw withPlainMessage(toApiError(response.status, await response.json().catch(() => null)));
  }
  saveFile(await response.blob(), fileName);
};

/**
 * Open / download the file of the current version.
 * @param {object} artifact – from getArtifact
 * @param {number|string} [projectId] – defaults to the current project
 */
export const downloadArtifactFile = async (artifact, projectId = PROJECT_ID) =>
  download(
    projectUrl(projectId, `/artifacts/${artifact.id}/download`),
    artifact.fileName || `${artifact.displayId}_v${artifact.version}`
  );

// ── Lead outcome (S3-42, S3-58) ───────────────────────────────────────────

/**
 * The project lead records the overall outcome for the current version: Accept, Revision
 * required or Escalate. Reviewer recommendations never decide it. The API asks for a summary
 * unless Accept – and always while the artifact is Escalated (how it was resolved) – and for
 * at least one submitted review of the version.
 * @param {{ artifactId: number, versionId?: number, outcome: "ACCEPTED"|"REVISION_REQUIRED"|"ESCALATED",
 *           summary?: string, followUp?: string }} disposition – artifactId: record id;
 *           versionId: the version shown (refused if a newer one was uploaded meanwhile)
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated artifact (as getArtifact)
 */
export const recordDisposition = async (
  { artifactId, versionId, outcome, summary = "", followUp = "" } = {},
  projectId = PROJECT_ID
) => {
  const body = await call(projectUrl(projectId, `/artifacts/${encodeURIComponent(artifactId)}/dispositions`), {
    method: "POST",
    body: { outcome, summary: summary.trim(), followUp: followUp.trim(), versionId },
  });
  return toDetails(body.artifact);
};

/**
 * Certifies one artifact version (S3-74). The approver and date are set by the system.
 * @param {{ artifactId: string, versionId?: string, validationRecord: string, approvedUse: string, limitations?: string }} input
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated artifact, shaped like getArtifact
 */
export const certifyArtifact = async (
  { artifactId, versionId, validationRecord, approvedUse, limitations = "" } = {},
  projectId = PROJECT_ID
) => {
  const body = await call(projectUrl(projectId, `/artifacts/${encodeURIComponent(artifactId)}/certify`), {
    method: "POST",
    body: {
      validationRecord: validationRecord.trim(),
      approvedUse: approvedUse.trim(),
      limitations: limitations.trim(),
      versionId,
    },
  });
  return toDetails(body.artifact);
};

// ── Review assignments (S3-45, S3-46, S3-58) ──────────────────────────────

/**
 * Project members who may be assigned a review – for ReviewerMultiSelect.
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<{ id: string, name: string }[]>} by name
 */
export const listArtifactReviewers = async (projectId = PROJECT_ID) =>
  (await call(projectUrl(projectId, "/artifact-reviewers"))).data.map((r) => ({ id: String(r.id), name: r.name }));

/**
 * Assign a review of the artifact's current version (Screen 3). Each reviewer gets an
 * assignment of their own and submits independently. The artifact goes to In Review.
 * The API refuses a reviewer already assigned to this version, a version that is no longer
 * the current one, and artifacts that cannot be reviewed (see getAssignBlockReason).
 * @param {{ artifactId: number, versionId: number, reviewerIds: string[], instructions?: string,
 *           dueDate?: string, documents?: File[] }} assignment – artifactId: record id;
 *           dueDate "YYYY-MM-DD"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the updated artifact (as getArtifact)
 */
export const assignReview = async (
  { artifactId, versionId, reviewerIds = [], instructions = "", dueDate = "", documents = [] } = {},
  projectId = PROJECT_ID
) => {
  const form = new FormData();
  reviewerIds.forEach((id) => form.append("reviewerIds", id));
  if (versionId) form.append("versionId", versionId);
  if (instructions.trim()) form.append("instructions", instructions.trim());
  if (dueDate) form.append("dueDate", dueDate);
  documents.forEach((file) => form.append("documents", file));
  const body = await sendForm(projectUrl(projectId, `/artifacts/${encodeURIComponent(artifactId)}/assignments`), form);
  return toDetails(body.artifact);
};

const toAssignmentRow = (a) => ({
  id: a.id,
  artifactId: a.artifactId,
  displayId: a.artifact?.displayId,
  artifactName: a.artifact?.name,
  version: plainVersion(a.version),
  dueDate: a.dueDate,
  status: REVIEW_ASSIGNMENT_STATUS_LABELS[a.status] || a.statusLabel,
  statusCode: a.status,
  // false when a newer version was uploaded since: this review is of an older one
  isCurrentVersion: a.isCurrentVersion !== false,
});

/**
 * The signed-in reviewer's review assignments (cancelled ones left out): open ones first,
 * earliest due date first, then submitted, newest first (the API's order).
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object[]>} rows: { id, artifactId, displayId, artifactName, version,
 *          dueDate, status (label), statusCode, isCurrentVersion }
 */
export const listMyReviewAssignments = async (projectId = PROJECT_ID) =>
  (await call(projectUrl(projectId, "/my-review-assignments"))).data.map(toAssignmentRow);

// ── Perform & record a review (S3-50, S3-58) ──────────────────────────────

// "/api/projects/1/…" (links in the API's answers) → "/projects/1/…" for apiUrl.
const apiPath = (url) => String(url).replace(/^\/api(?=\/)/, "");

// The API's review screen → what the page shows.
const toMyReview = ({ assignment, materials, review, canEdit }) => {
  const exec = materials.executionInputs || {};
  const trace = toTraceability({
    run: exec.run,
    prompt: exec.prompt,
    evidenceBaseline: exec.evidenceBaseline,
    evidence: materials.evidence?.items,
    parent: materials.parentVersion,
  });
  return {
    ...toAssignmentRow(assignment),
    assignmentId: assignment.id,
    instructions: assignment.instructions,
    canEdit: Boolean(canEdit),
    // The locked version: its own file, even after a newer version was uploaded.
    fileName: materials.version?.file?.name || null,
    downloadPath: materials.version?.downloadUrl ? apiPath(materials.version.downloadUrl) : null,
    // Linked automatically, read-only.
    materials: {
      parent: trace.parent,
      supportingFiles: (materials.supportingOutputs || []).map((f) => ({
        id: f.id,
        displayId: f.displayId,
        name: f.name,
        version: plainVersion(f.version),
      })),
      execution: trace.execution,
      prompt: trace.prompt,
      evidence: trace.evidence,
      documents: (assignment.documents || []).map((d) => ({ id: d.id, name: d.file?.name })), // from the lead
    },
    // The reviewer's draft or submitted review; null before anything is saved.
    review: review && {
      comments: review.comments || "",
      recommendation: review.recommendation || "",
      attachments: (review.files || []).map((f) => ({ id: f.id, name: f.file?.name })),
      savedAt: review.savedAt,
      submittedAt: review.submittedAt,
    },
  };
};

const getReviewScreen = async (assignmentId, projectId) =>
  toMyReview(await call(projectUrl(projectId, `/review-assignments/${encodeURIComponent(assignmentId)}`)));

/**
 * The signed-in reviewer's review of one artifact version – Screen 4: the assignment, the
 * linked review materials (read-only) and the draft or submitted review.
 * @param {string} artifactId – display ID, e.g. "AR-002"
 * @param {string} version – e.g. "1.1"
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} { assignmentId, displayId, artifactName, version, isCurrentVersion,
 *          status, statusCode, instructions, dueDate, canEdit, fileName, downloadPath,
 *          materials, review }
 */
export const getMyReview = async (artifactId, version, projectId = PROJECT_ID) => {
  const wanted = String(artifactId).toUpperCase();
  const match = (await listMyReviewAssignments(projectId)).find(
    (row) => row.displayId === wanted && row.version === plainVersion(version)
  );
  if (!match) throw new ApiError(`No review of ${wanted} v${plainVersion(version)} is assigned to you.`, 404);
  return getReviewScreen(match.id, projectId);
};

/** Open / download the locked version of a review (from getMyReview). */
export const downloadReviewVersion = async (review) =>
  download(review.downloadPath, review.fileName || `${review.displayId}_v${review.version}`);

const reviewForm = ({ comments = "", recommendation = "", attachments = [] }) => {
  const form = new FormData();
  form.append("comments", comments);
  form.append("recommendation", recommendation || "");
  attachments.forEach((file) => form.append("attachments", file));
  return form;
};

/**
 * Save the review as a draft (In Progress). Nothing is required; the reviewer can come back.
 * New attachments are added to the ones already saved.
 * @param {{ assignmentId: number, comments?: string, recommendation?: string,
 *           attachments?: File[] }} review – recommendation: code
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the review, as getMyReview
 */
export const saveReviewDraft = async ({ assignmentId, ...review } = {}, projectId = PROJECT_ID) => {
  await sendForm(projectUrl(projectId, `/review-assignments/${encodeURIComponent(assignmentId)}/review`), reviewForm(review), "PUT");
  return getReviewScreen(assignmentId, projectId);
};

/**
 * Submit the review: records reviewer, time, version, comments, attachments and the
 * recommendation. The API asks for a recommendation, and for comments with Revision required
 * or Escalate. After this the review is read-only; the project lead records the overall
 * outcome. Nothing here changes the artifact or the evidence.
 * @param {object} review – as saveReviewDraft
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} the review, as getMyReview
 */
export const submitReview = async ({ assignmentId, ...review } = {}, projectId = PROJECT_ID) => {
  await sendForm(projectUrl(projectId, `/review-assignments/${encodeURIComponent(assignmentId)}/review/submit`), reviewForm(review));
  return getReviewScreen(assignmentId, projectId);
};
