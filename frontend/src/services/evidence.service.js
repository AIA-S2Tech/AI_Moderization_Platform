// Evidence service (S3-01, real APIs since S3-21) – Evidence Repository v1.0 screens.
// The only way the Evidence screens get their data:
//   list / details / manifest / permissions   GET  /projects/:id/evidence…
//   upload                                    POST /projects/:id/evidence (multipart)
//   intake review, single / bulk              POST …/evidence/:id/reviews, …/evidence/reviews
//   baselines                                 …/projects/:id/evidence-baselines
// (backend/app/repositories/evidence_*.py)
//
// In the API every version is its own evidence row with its own `id`; all versions of an item
// share one display ID (EV-001). The screens use the display ID in links.
//
// Every function is async. When the API refuses, it throws an Error whose `message` is ready
// to show (all reasons in plain words, e.g. "EV-004 is quarantined and cannot be approved.").
//
// List rows (listEvidence) carry labels for display, search and filters, plus the codes:
//   { id, displayId, name, category, categoryCode, version, status, statusCode, ... }

import { EVIDENCE_BASELINE_STATUS, getEvidenceCategoryLabel } from "../config/evidence";
import { apiRequest, apiUrl, ApiError, authHeaders, toApiError } from "./apiClient";

// The project the repository belongs to – same rule as services/repository.service.js.
// Screens with the project in their address pass that one instead.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

/** The project whose evidence these functions use – for links like /projects/1/evidence/EV-001. */
export const getEvidenceProjectId = () => PROJECT_ID;

const projectUrl = (projectId, path) => `/projects/${encodeURIComponent(projectId || PROJECT_ID)}${path}`;

const PAGE_SIZE = 100; // the API's maximum

// ── Errors ────────────────────────────────────────────────────────────────

// Every reason in the API's details, e.g. { evidence: ["EV-004 is …", "EV-005 is …"] }.
// allowedRoles is a list of role codes, not a message.
const reasonsOf = (details) =>
  Object.entries(details || {})
    .filter(([key]) => key !== "allowedRoles")
    .flatMap(([, value]) => [value].flat(Infinity))
    .flatMap((value) => (value && typeof value === "object" ? reasonsOf(value) : [value]))
    .filter((value) => typeof value === "string");

// "Invalid upload" + "Version 1.1 already exists." → "Invalid upload. Version 1.1 already exists."
const withPlainMessage = (err) => {
  const main = err.serverMessage || err.message;
  const reasons = reasonsOf(err.details).filter((reason) => reason !== main);
  if (reasons.length) err.message = `${main.replace(/[.\s]*$/, "")}. ${[...new Set(reasons)].join(" ")}`;
  else err.message = main;
  return err;
};

const call = async (path, options) => {
  try {
    return await apiRequest(path, options);
  } catch (err) {
    throw withPlainMessage(err);
  }
};

// ── API rows → screen rows ────────────────────────────────────────────────

// The screens write "v" themselves; older rows are stored as "v1.0".
const plainVersion = (version) => String(version || "").replace(/^v/i, "");

const toRow = (row) => ({
  id: row.id,
  displayId: row.displayId,
  name: row.name,
  category: getEvidenceCategoryLabel(row.category) === row.category ? row.categoryLabel : getEvidenceCategoryLabel(row.category),
  categoryCode: row.category,
  version: plainVersion(row.version),
  status: row.statusLabel,
  statusCode: row.status,
  fileName: row.fileName,
  uploadedBy: row.uploadedByName,
  uploadedAt: row.createdAt,
  provenance: row.provenance,
  limitations: row.limitations,
  securityStatus: row.securityStatus,
  ingestionStatus: row.ingestionStatus,
  securityFindings: row.securityFindings || [],
  ingestionMessages: row.ingestionMessages || [],
  isEligible: row.isEligible,
  revokedAt: row.revokedAt,
});

const toFile = (file) => ({
  id: file.id,
  path: file.path,
  size: file.sizeBytes,
  extractionStatus: file.status,
  isExcluded: file.isExcluded,
  exclusionReason: file.exclusionReason,
  failureReason: file.reason,
});

const toReview = (review) => ({
  id: review.id,
  version: plainVersion(review.version),
  decision: review.decision,
  reviewer: review.reviewerName,
  reviewedAt: review.reviewedAt,
  reason: review.reason,
  limitations: review.limitations,
});

const toBaseline = (baseline) => ({
  id: baseline.id,
  version: baseline.version,
  status: baseline.status,
  purpose: baseline.purpose,
  itemCount: baseline.itemCount,
  authorizedBy: baseline.authorizedByName,
  authorizedAt: baseline.authorizedAt,
  // only when one baseline is opened
  items: baseline.items && baseline.items.map((item) => ({ ...item, version: plainVersion(item.version) })),
});

// ── List and details (Screens 1 and 3) ────────────────────────────────────

const fetchRows = async (projectId, query) => {
  const rows = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = new URLSearchParams({ sort: "displayId", ...query, page, pageSize: PAGE_SIZE });
    const body = await call(projectUrl(projectId, `/evidence?${params}`));
    rows.push(...body.data.map(toRow));
    totalPages = body.pagination.totalPages;
    page += 1;
  } while (page <= totalPages);
  return rows;
};

/**
 * Evidence items of the project (the newest version of each) – Screen 1 list. One repository
 * per project: workspaces filter it, they never get a copy.
 * @returns {Promise<object[]>} rows, see the top of this file
 */
export const listEvidence = async () => fetchRows(PROJECT_ID);

// "EV-001" → the id of its newest version.
const findEvidenceId = async (displayId, projectId) => {
  const wanted = String(displayId).toUpperCase();
  const match = (await fetchRows(projectId, { search: wanted })).find((row) => row.displayId === wanted);
  if (!match) throw new ApiError("This evidence item was not found in the project.", 404);
  return match.id;
};

/**
 * One evidence version with its files.
 * A ZIP has the files of its manifest (each with an id, so it can be excluded); any other
 * upload is the one stored file.
 * @param {number} versionId – record id of the version
 * @param {number|string} [projectId] – defaults to the current project
 * @returns {Promise<object>} row (see the top of this file) + { files, versions }
 */
export const getEvidenceVersion = async (versionId, projectId) => {
  const [row, manifest] = await Promise.all([
    call(projectUrl(projectId, `/evidence/${versionId}`)),
    call(projectUrl(projectId, `/evidence/${versionId}/manifest`)),
  ]);
  return {
    ...toRow(row),
    isCurrent: (row.versions.find((v) => v.id === row.id) || {}).isCurrent,
    files: row.package ? manifest.files.map(toFile) : [{ path: row.fileName, size: row.fileSize }],
    versions: row.versions.map((v) => ({
      id: v.id,
      version: plainVersion(v.version),
      status: v.statusLabel,
      isCurrent: v.isCurrent,
      uploadedBy: v.uploadedByName,
      uploadedAt: v.createdAt,
    })),
  };
};

/**
 * One evidence item: its newest version with files, all its versions and the intake review
 * history – Screens 3 and 4.
 * @param {string} displayId – e.g. "EV-001"
 * @param {number|string} [projectId] – defaults to the current project
 */
export const getEvidence = async (displayId, projectId) => {
  const id = await findEvidenceId(displayId, projectId);
  const [record, history] = await Promise.all([
    getEvidenceVersion(id, projectId),
    call(projectUrl(projectId, `/evidence/${id}/reviews`)),
  ]);
  return { ...record, reviews: history.data.map(toReview) };
};

/** May the signed-in user download originals? The API checks the project role again. */
export const canDownloadOriginal = async (projectId) =>
  Boolean((await call(projectUrl(projectId, "/evidence/permissions"))).can_download_original);

// ── Upload (Screen 2) ─────────────────────────────────────────────────────

// XMLHttpRequest instead of fetch: it reports how much of the file has been sent.
const postForm = (path, form, onProgress) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", apiUrl(path));
    Object.entries(authHeaders()).forEach(([name, value]) => xhr.setRequestHeader(name, value));
    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // not JSON, e.g. a proxy's error page – the status is enough
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(withPlainMessage(toApiError(xhr.status, data)));
    };
    xhr.onerror = () => reject(new ApiError("Could not reach the server. Please try again.", 0));
    xhr.send(form);
  });

/**
 * Upload evidence – one file, a batch of documents or one ZIP package – or a new version of
 * an existing item (parentId, one file). Upload does not authorize AI use: everything is
 * saved as Pending Review. The API saves each file of a batch as its own item, named
 * "<name> - <file name>".
 * @param {{ files: File[], name: string, version: string, category: string, source?: string,
 *           provenance?: string, limitations?: string, parentId?: number,
 *           capability?: string }} upload – category / source are codes; capability is a
 *        workspace key, e.g. "legacyDiscovery"
 * @param {{ onProgress?: (percent: number) => void, projectId?: number|string }} [options]
 * @returns {Promise<object[]>} the saved rows. A quarantined or unreadable file is saved too:
 *          see securityStatus / securityFindings and ingestionStatus / ingestionMessages
 */
export const uploadEvidence = async ({ files, capability, ...fields }, { onProgress, projectId } = {}) => {
  const form = new FormData();
  files.forEach((file) => form.append("file", file));
  if (capability) form.append("capability", capability.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
  Object.entries(fields).forEach(([name, value]) => {
    if (value) form.append(name, value);
  });
  const body = await postForm(projectUrl(projectId, "/evidence"), form, onProgress);
  return (body.data || [body]).map(toRow);
};

// ── Intake review (Screen 4) ──────────────────────────────────────────────

/**
 * Record an intake review decision on one or more items. Several items go in one request:
 * the API saves them as one batch, or saves nothing when one of them is refused.
 * Approval means suitable and authorized for use – not that the content is accurate.
 * @param {{ evidenceIds: number[], decision: "APPROVED"|"ON_HOLD"|"REJECTED",
 *           checklist: object, limitations?: string, reason?: string,
 *           excludedFiles: { fileId: number, reason: string }[] }} review – excludedFiles is
 *        the complete list for these items: a file that is not in it is included again
 * @param {number|string} [projectId]
 */
export const reviewEvidence = async ({ evidenceIds, ...review }, projectId) =>
  evidenceIds.length === 1
    ? call(projectUrl(projectId, `/evidence/${evidenceIds[0]}/reviews`), { method: "POST", body: review })
    : call(projectUrl(projectId, "/evidence/reviews"), { method: "POST", body: { evidenceIds, ...review } });

// ── Baselines (Screen 5) ──────────────────────────────────────────────────

/**
 * Evidence versions to choose from for a baseline: the newest version of each item, plus an
 * earlier version that is still approved while a newer one waits for its review.
 * `isEligible` comes from the API (approved, not revoked, not quarantined).
 */
export const listBaselineEvidence = async (projectId) => {
  const rows = await fetchRows(projectId, { versions: "all" });
  const newest = {};
  rows.forEach((row) => {
    newest[row.displayId] = Math.max(newest[row.displayId] || 0, row.id);
  });
  return rows.filter((row) => row.isEligible || row.id === newest[row.displayId]);
};

/** Baselines of the project without their items, newest first; a draft is on top. */
export const getEvidenceBaselines = async (projectId) =>
  (await call(projectUrl(projectId, "/evidence-baselines"))).data.map(toBaseline);

/** One baseline with its items. */
export const getEvidenceBaseline = async (baselineId, projectId) =>
  toBaseline(await call(projectUrl(projectId, `/evidence-baselines/${baselineId}`)));

/**
 * Version of the baseline being created: the draft's own, or the next one (v1.1 → v1.2).
 * @param {object[]} list – from getEvidenceBaselines (newest first)
 */
export const getNextBaselineVersion = ([latest] = []) => {
  if (!latest) return "v1.0"; // a project's first baseline
  if (latest.status === EVIDENCE_BASELINE_STATUS.DRAFT) return latest.version;
  const [major, minor] = latest.version.replace(/^v/, "").split(".").map(Number);
  return `v${major}.${minor + 1}`;
};

/**
 * Save the selection as the project's draft and authorize it: a fixed list of approved
 * evidence versions. Earlier baselines are never changed. When only the authorization is
 * refused, the draft stays saved.
 * @param {{ draftId?: number, evidenceIds: number[], purpose?: string }} baseline – draftId
 *        when the project already has a draft
 * @param {number|string} [projectId]
 * @returns {Promise<object>} the authorized baseline
 */
export const authorizeEvidenceBaseline = async ({ draftId, evidenceIds, purpose }, projectId) => {
  const path = projectUrl(projectId, "/evidence-baselines");
  const draft = await call(draftId ? `${path}/${draftId}` : path, {
    method: draftId ? "PATCH" : "POST",
    body: { evidenceIds, purpose: purpose || null },
  });
  return toBaseline(await call(`${path}/${draft.id}/authorize`, { method: "POST" }));
};

// ── Downloads (Screen 3) ──────────────────────────────────────────────────

const saveFile = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

/**
 * Download the file manifest of one evidence version as CSV: original path, size,
 * extraction status, excluded and reason.
 * @param {object} version – from getEvidence / getEvidenceVersion
 */
export const downloadEvidenceManifest = async (version) => {
  const header = ["Path", "Size (bytes)", "Extraction status", "Excluded", "Reason"];
  const rows = version.files.map((f) => [
    f.path,
    f.size,
    f.extractionStatus,
    f.isExcluded ? "Yes" : "No",
    f.exclusionReason || f.failureReason || "",
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  saveFile(new Blob([csv], { type: "text/csv" }), `${version.displayId}_v${version.version}_manifest.csv`);
};

/**
 * Download the stored original of one evidence version (authorized users only).
 * @param {object} version – from getEvidence / getEvidenceVersion
 * @param {number|string} [projectId]
 */
export const downloadEvidenceOriginal = async (version, projectId) => {
  let response;
  try {
    response = await fetch(apiUrl(projectUrl(projectId, `/evidence/${version.id}/download`)), { headers: authHeaders() });
  } catch {
    throw new ApiError("Could not reach the server. Please try again.", 0);
  }
  if (!response.ok) throw withPlainMessage(toApiError(response.status, await response.json().catch(() => null)));
  saveFile(await response.blob(), version.fileName);
};
