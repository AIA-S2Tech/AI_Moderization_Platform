// Repository service (T-12, real APIs since S2-35).
// The only way pages / templates get repository data. Each function calls the backend:
//   Evidence   GET / POST /api/projects/:projectId/evidence, GET …/evidence/:id/download
//   Artifacts  GET /api/projects/:projectId/artifacts, POST …/artifact-folders,
//              PATCH …/artifacts/:id/status
//   Certified  GET / POST /api/projects/:projectId/certified-items
//   Approvers  GET /api/projects/:projectId/members
// API rows are mapped to the shape the panels and modals already use (labels for
// type / source / status, workspace keys like "legacyDiscovery"), so callers don't change.
//
// Every function is async. On failure it throws an Error with `message` (from the API),
// `status` (HTTP code) and `details` ({ field: [messages] } when the API sends them).

const API_BASE_URL = process.env.REACT_APP_API_BASE_URL;

// The project the repositories belong to. There is no project picker yet, so it comes from
// the environment (REACT_APP_PROJECT_ID), default 1 = the demo project MMIS.
const PROJECT_ID = process.env.REACT_APP_PROJECT_ID || 1;
const projectUrl = (path) => `${API_BASE_URL}/projects/${PROJECT_ID}${path}`;

// The API allows up to 100 rows per page; the panels page on the full list.
const PAGE_SIZE_ALL = 100;

const authHeaders = () => {
  const user = JSON.parse(localStorage.getItem("user") || "null");
  return user?.access_token ? { Authorization: `Bearer ${user.access_token}` } : {};
};

const apiError = (response, data) => {
  const error = new Error((data && data.error) || "Something went wrong. Please try again.");
  error.status = response.status;
  error.details = (data && data.details) || {};
  return error;
};

const request = async (url, { method = "GET", json, body } = {}) => {
  const headers = authHeaders();
  if (json !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method,
    headers,
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw apiError(response, data);
  return data;
};

// Workspace key (config/routes.js) ↔ capability code (API): legacyDiscovery ↔ legacy-discovery
const toCapabilityCode = (key) => key && key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const toCapabilityKey = (code) => code && code.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// ── API row → panel row ─────────────────────────────────────────────────
const MAPPERS = {
  evidence: (row) => ({
    id: row.id,
    name: row.name,
    type: row.typeLabel,
    source: row.sourceLabel,
    dateAdded: row.dateAdded,
    status: row.statusLabel,
    classification: row.classificationLabel,
    version: row.version,
    capability: toCapabilityKey((row.capabilities || [])[0]),
    fileName: row.fileName,
    hasFile: row.hasFile,
  }),
  artifacts: (row) => ({
    id: row.id,
    name: row.name,
    fileType: row.fileType,
    capability: toCapabilityKey(row.capability),
    version: row.version,
    status: row.statusLabel,
    owner: row.owner,
    lastUpdated: row.lastUpdated,
  }),
  certified: (row) => ({
    id: row.id,
    name: row.name,
    fileType: row.fileType,
    capability: toCapabilityKey(row.capability),
    type: row.typeLabel,
    version: row.version,
    certifiedDate: row.certifiedDate,
    approver: (row.approvers || []).map((a) => a.name).join(", "),
    sourceEvidenceIds: row.sourceEvidenceIds,
  }),
};

const LIST_PATHS = {
  evidence: "/evidence",
  artifacts: "/artifacts",
  certified: "/certified-items",
};

const getListPath = (repositoryKey) => {
  const path = LIST_PATHS[repositoryKey];
  if (!path) throw new Error(`Unknown repository "${repositoryKey}"`);
  return path;
};

/**
 * List the items of one repository (all pages).
 * @param {"evidence"|"artifacts"|"certified"} repositoryKey
 * @param {{ capability?: string }} [options] – workspace key (config/routes.js
 *        WORKSPACE_ROUTES) to return only that capability's items
 * @returns {Promise<object[]>}
 */
export const getRepositoryItems = async (repositoryKey, { capability } = {}) => {
  const path = getListPath(repositoryKey);
  const items = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = new URLSearchParams({ page, pageSize: PAGE_SIZE_ALL });
    if (capability) params.set("capability", toCapabilityCode(capability));
    const data = await request(projectUrl(`${path}?${params}`));
    items.push(...data.data.map(MAPPERS[repositoryKey]));
    totalPages = data.pagination.totalPages;
    page += 1;
  } while (page <= totalPages);
  return items;
};

/**
 * Item count per repository – for the Repositories hub and dashboard tiles.
 * @returns {Promise<{ evidence: number, artifacts: number, certified: number }>}
 */
export const getRepositoryCounts = async () => {
  const keys = Object.keys(LIST_PATHS);
  const totals = await Promise.all(
    keys.map((key) => request(projectUrl(`${LIST_PATHS[key]}?pageSize=1`)).then((data) => data.pagination.total))
  );
  return Object.fromEntries(keys.map((key, i) => [key, totals[i]]));
};

/**
 * Add an item to a repository:
 *   evidence  – upload one file:  { file, type, source, classification, version, capability }
 *               (type / source / classification are codes, e.g. SOURCE_CODE)
 *   artifacts – new folder:       { name, capability }
 *   certified – certify artifact: { artifactId, version, approverId, certifiedDate, type, evidenceIds }
 * `capability` is a workspace key, e.g. "legacyDiscovery".
 * @returns {Promise<object>} the stored item
 */
export const addRepositoryItem = async (repositoryKey, item) => {
  if (repositoryKey === "evidence") {
    const form = new FormData();
    form.append("file", item.file);
    ["type", "source", "classification", "version"].forEach((field) => form.append(field, item[field]));
    form.append("capability", toCapabilityCode(item.capability));
    return MAPPERS.evidence(await request(projectUrl("/evidence"), { method: "POST", body: form }));
  }
  if (repositoryKey === "artifacts") {
    const folder = await request(projectUrl("/artifact-folders"), {
      method: "POST",
      json: { name: item.name, capability: toCapabilityCode(item.capability) },
    });
    return { ...folder, capability: toCapabilityKey(folder.capability) };
  }
  if (repositoryKey === "certified") {
    return MAPPERS.certified(await request(projectUrl("/certified-items"), { method: "POST", json: item }));
  }
  throw new Error(`Unknown repository "${repositoryKey}"`);
};

/**
 * Move an artifact to its next review step (Generated → In Review → Revised → Ready for
 * Certification). The API refuses a skipped step with a message, e.g. "An artifact in
 * In Review cannot move to In Review".
 * @param {number} artifactId
 * @param {"IN_REVIEW"|"REVISED"|"READY_FOR_CERTIFICATION"} status – status code
 * @returns {Promise<object>} the updated artifact row
 */
export const changeArtifactStatus = async (artifactId, status) =>
  MAPPERS.artifacts(
    await request(projectUrl(`/artifacts/${artifactId}/status`), { method: "PATCH", json: { status } })
  );

/**
 * Download an evidence file (the stored original) – the browser saves it.
 * @param {{ id: number, fileName?: string, name: string }} item – an evidence row
 */
export const downloadEvidence = async (item) => {
  const response = await fetch(projectUrl(`/evidence/${item.id}/download`), { headers: authHeaders() });
  if (!response.ok) throw apiError(response, await response.json().catch(() => null));
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = item.fileName || item.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

// Project roles that can approve a certified item (the API checks the same).
const APPROVER_ROLES = ["LEAD", "SME", "APPROVER"];

/**
 * Project members who can approve a certified item – for the Approver dropdown.
 * @returns {Promise<{ id: number, name: string }[]>} id is the user id
 */
export const getApprovers = async () => {
  const { data } = await request(projectUrl("/members"));
  const byUser = new Map();
  data
    .filter((member) => APPROVER_ROLES.includes(member.role))
    .forEach((member) => byUser.set(member.userId, { id: member.userId, name: member.name }));
  return [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name));
};
