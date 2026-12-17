// Evidence service (S3-01) – Evidence Repository v1.0 screens.
// Mock-first: every function works on in-memory copies of mocks/evidence.js, so changes
// last until the page is reloaded. When the evidence APIs are ready (S3-21), only the
// function bodies change – names, arguments and returned shapes stay the same.
//
// Every function is async and throws an Error with a plain `message` when it refuses.
//
// List rows (listEvidence) carry labels for display, search and filters, plus the codes:
//   { id, displayId, name, category, categoryCode, version, status, statusCode, ... }

import { evidenceBaselinesMock, evidenceItemsMock } from "../mocks/evidence";
import {
  DECISIONS_NEEDING_REASON,
  EVIDENCE_BASELINE_STATUS,
  EVIDENCE_CATEGORIES,
  EVIDENCE_STATUS,
  EXTRACTION_STATUS,
  INGESTION_STATUS,
  INTAKE_DECISION_STATUS,
  SECURITY_STATUS,
  getEvidenceCategoryLabel,
  getEvidenceStatusLabel,
} from "../config/evidence";
import { REPOSITORY_KEYS, formatDisplayId } from "../config/repositories";

// The project the repository belongs to – same rule as services/repository.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

/** The project whose evidence these functions use – for links like /projects/1/evidence/EV-001. */
export const getEvidenceProjectId = () => PROJECT_ID;

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) =>
  new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

const fail = (message) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), MOCK_DELAY_MS));

const clone = (value) => JSON.parse(JSON.stringify(value));

// In-memory copies so changes made during a session stick until the page is reloaded.
const items = clone(evidenceItemsMock);
const baselines = clone(evidenceBaselinesMock);

const projectItems = (projectId = PROJECT_ID) => items.filter((item) => item.projectId === Number(projectId));
// By record id (1) or display ID ("EV-001").
const findItem = (id, projectId) =>
  projectItems(projectId).find((item) => item.id === Number(id) || item.displayId === String(id).toUpperCase());
const nowIso = () => new Date().toISOString();
const isZip = (name) => /\.zip$/i.test(name || "");

// Stored record → row / record with labels added (codes kept).
const toRow = (item) => ({
  id: item.id,
  displayId: item.displayId,
  name: item.name,
  category: getEvidenceCategoryLabel(item.category),
  categoryCode: item.category,
  version: item.version,
  status: getEvidenceStatusLabel(item.status),
  statusCode: item.status,
  fileName: item.fileName,
  uploadedBy: item.uploadedBy,
  uploadedAt: item.uploadedAt,
});

const toRecord = (item) => ({ ...clone(item), ...toRow(item) });

/**
 * Evidence items of the project – Screen 1 list. One repository per project:
 * workspaces filter it, they never get a copy.
 * @returns {Promise<object[]>} rows, see the top of this file
 */
export const listEvidence = async () => respond(projectItems().map(toRow));

/**
 * One evidence item with its versions (each with its own file manifest), intake review
 * history and what the signed-in user may do – Screen 3.
 * @param {number|string} id – record id or display ID, e.g. "EV-001"
 * @param {number} [projectId] – defaults to the current project
 * @returns {Promise<object>} record; `canDownloadOriginal` comes from the server's role check
 */
export const getEvidence = async (id, projectId) => {
  const item = findItem(id, projectId);
  if (!item) return fail("This evidence item was not found in the project.");
  // Downloads are restricted by role; the API decides. The mock allows it.
  return respond({ ...toRecord(item), canDownloadOriginal: true });
};

// What the server reports after storing the files: security scan and package processing.
// Mock only – a file name containing "unsafe" is quarantined and one containing "corrupt"
// fails processing, so the messages on Screen 2 can be tried. The real checks are the API's.
const scanUpload = (files) => {
  const unsafe = files.filter((f) => /unsafe/i.test(f.name));
  const corrupt = files.filter((f) => /corrupt/i.test(f.name));
  const zip = files.length === 1 && isZip(files[0].name);
  let ingestionStatus = INGESTION_STATUS.COMPLETE;
  if (corrupt.length) ingestionStatus = corrupt.length === files.length ? INGESTION_STATUS.FAILED : INGESTION_STATUS.PARTIAL;
  // A ZIP is unpacked on the server; its manifest appears when processing finishes.
  else if (zip) ingestionStatus = INGESTION_STATUS.PROCESSING;
  return {
    securityStatus: unsafe.length ? SECURITY_STATUS.QUARANTINED : SECURITY_STATUS.CLEAN,
    ingestionStatus,
    files: zip
      ? []
      : files.map((f) => ({
          path: f.name,
          size: f.size || 0,
          extractionStatus: corrupt.includes(f) ? EXTRACTION_STATUS.FAILED : EXTRACTION_STATUS.EXTRACTED,
          isExcluded: false,
          exclusionReason: null,
          failureReason: corrupt.includes(f) ? "The file could not be read." : null,
        })),
  };
};

/**
 * Upload evidence – one file, a batch of related documents or one ZIP package – or a new
 * version of an existing item (parentId). Upload does not authorize AI use: the item is
 * saved as Pending Review. A new version keeps the earlier versions and needs its own
 * intake approval.
 * @param {{ files: File[]|{name:string,size:number}[], name: string, category: string,
 *           version: string, provenance?: string, limitations?: string,
 *           uploadedBy?: string, parentId?: number }} upload – category is a code, e.g. SOURCE_CODE
 * @param {{ onProgress?: (percent: number) => void }} [options]
 * @returns {Promise<object>} the saved record, incl. securityStatus / ingestionStatus of the
 *          new version (QUARANTINED, PARTIAL or FAILED are reported, never hidden)
 */
export const uploadEvidence = async (upload, { onProgress } = {}) => {
  const { name, category, version, parentId } = upload || {};
  const files = (upload && upload.files) || [];
  if (!files.length) return fail("Choose a file or ZIP package to upload.");
  if (files.length > 1 && files.some((f) => isZip(f.name))) {
    return fail("Upload a ZIP package on its own, not together with other files.");
  }
  if (!name || !name.trim()) return fail("Enter an evidence name.");
  if (!EVIDENCE_CATEGORIES.some((c) => c.value === category)) return fail("Choose a category.");
  if (!version || !version.trim()) return fail("Enter a version.");

  if (onProgress) {
    onProgress(40);
    await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
    onProgress(100);
  }

  const uploadedAt = nowIso();
  const uploadedBy = upload.uploadedBy || "You";
  const fileName = files.length === 1 ? files[0].name : `${files.length} files`;
  const newVersion = {
    version: version.trim(),
    status: EVIDENCE_STATUS.PENDING_REVIEW,
    fileName,
    uploadedBy,
    uploadedAt,
    isCurrent: true,
    ...scanUpload(files),
  };

  if (parentId) {
    const item = findItem(parentId);
    if (!item) return fail("The evidence item for this new version was not found.");
    if (item.versions.some((v) => v.version === newVersion.version)) {
      return fail(`Version ${newVersion.version} already exists for ${item.displayId}.`);
    }
    item.versions.forEach((v) => {
      v.isCurrent = false;
    });
    item.versions.unshift(newVersion);
    Object.assign(item, {
      name: name.trim(),
      category,
      version: newVersion.version,
      status: EVIDENCE_STATUS.PENDING_REVIEW,
      provenance: upload.provenance || item.provenance,
      limitations: upload.limitations ?? item.limitations,
      fileName,
      uploadedBy,
      uploadedAt,
    });
    return respond(toRecord(item));
  }

  const nextNumber = Math.max(0, ...projectItems().map((i) => Number(i.displayId.split("-")[1]) || 0)) + 1;
  const item = {
    id: Math.max(0, ...items.map((i) => i.id)) + 1,
    projectId: PROJECT_ID,
    displayId: formatDisplayId(REPOSITORY_KEYS.EVIDENCE, nextNumber),
    name: name.trim(),
    category,
    version: newVersion.version,
    status: EVIDENCE_STATUS.PENDING_REVIEW,
    provenance: upload.provenance || "",
    description: "",
    limitations: upload.limitations || "",
    fileName,
    uploadedBy,
    uploadedAt,
    versions: [newVersion],
    reviews: [],
  };
  items.push(item);
  return respond(toRecord(item));
};

/**
 * Record an intake review decision on one or more items (bulk review uses one batch).
 * Approval means suitable and authorized for use – not that the content is accurate.
 * Only Pending Review items can be reviewed. Excluded files are named explicitly, each
 * with a reason, and are marked on that version's manifest.
 * @param {{ evidenceIds: number[], decision: "APPROVED"|"ON_HOLD"|"REJECTED",
 *           checklist: object, limitations?: string, reason?: string, reviewer?: string,
 *           exclusions?: { [evidenceId]: { path: string, reason: string }[] } }} review
 * @returns {Promise<object[]>} the updated records
 */
export const reviewEvidence = async (review) => {
  const { evidenceIds = [], decision, checklist = {}, limitations = "", reason = "", exclusions = {} } = review || {};
  if (!INTAKE_DECISION_STATUS[decision]) return fail("Choose a review decision.");
  if (DECISIONS_NEEDING_REASON.includes(decision) && !reason.trim()) {
    return fail("Enter a reason for placing evidence on hold or rejecting it.");
  }
  const targets = evidenceIds.map((id) => findItem(id));
  if (!targets.length || targets.some((item) => !item)) return fail("Select the evidence items to review.");
  const notPending = targets.filter((item) => item.status !== EVIDENCE_STATUS.PENDING_REVIEW);
  if (notPending.length) {
    return fail(`Only Pending Review evidence can be reviewed: ${notPending.map((i) => i.displayId).join(", ")} is not.`);
  }
  const missingReason = Object.values(exclusions).flat().find((x) => !x.reason || !x.reason.trim());
  if (missingReason) return fail(`Enter a reason for excluding ${missingReason.path}.`);

  const reviewedAt = nowIso();
  const reviewer = review.reviewer || "You";
  const bulkBatchId = targets.length > 1 ? `batch-${Date.now()}` : null;
  targets.forEach((item) => {
    const status = INTAKE_DECISION_STATUS[decision];
    const excluded = exclusions[item.id] || [];
    item.status = status;
    if (limitations.trim()) item.limitations = limitations.trim();
    const current = item.versions.find((v) => v.isCurrent);
    if (current) {
      current.status = status;
      excluded.forEach((x) => {
        const file = (current.files || []).find((f) => f.path === x.path);
        if (file) Object.assign(file, { isExcluded: true, exclusionReason: x.reason.trim(), excludedBy: reviewer, excludedAt: reviewedAt });
      });
    }
    item.reviews.unshift({
      decision,
      reviewer,
      reviewedAt,
      version: item.version,
      checklist: clone(checklist),
      limitations: limitations.trim(),
      reason: reason.trim() || null,
      exclusions: excluded.map((x) => ({ path: x.path, reason: x.reason.trim() })),
      bulkBatchId,
    });
  });
  return respond(targets.map(toRecord));
};

/**
 * Evidence baselines of the project, newest first – Screen 5.
 * @returns {Promise<object[]>}
 */
export const getEvidenceBaselines = async () =>
  respond(
    clone(baselines.filter((b) => b.projectId === PROJECT_ID)).sort((a, b) => b.id - a.id)
  );

// "v1.1" → "v1.2"
const nextBaselineVersion = (version) => {
  const [major, minor] = String(version || "v1.0").replace(/^v/, "").split(".").map(Number);
  return `v${major || 1}.${(minor || 0) + 1}`;
};

/**
 * Version the next baseline gets ("Create baseline v1.2 (draft)").
 * @param {object[]} list – from getEvidenceBaselines (newest first)
 */
export const getNextBaselineVersion = (list = []) => nextBaselineVersion(list[0] && list[0].version);

/**
 * Authorize a new evidence baseline: a fixed list of Approved for Use versions.
 * Earlier baselines are never changed.
 * @param {{ evidenceIds: number[], purpose?: string, authorizedBy?: string }} baseline
 * @returns {Promise<object>} the authorized baseline
 */
export const authorizeEvidenceBaseline = async ({ evidenceIds = [], purpose = "", authorizedBy } = {}) => {
  const selected = evidenceIds.map((id) => findItem(id));
  if (!selected.length || selected.some((item) => !item)) return fail("Select the evidence to include.");
  const notEligible = selected.filter((item) => item.status !== EVIDENCE_STATUS.APPROVED_FOR_USE);
  if (notEligible.length) {
    return fail(
      `Only Approved for Use evidence can be included: ${notEligible.map((i) => i.displayId).join(", ")} is not eligible.`
    );
  }

  const projectBaselines = baselines.filter((b) => b.projectId === PROJECT_ID);
  const latest = projectBaselines.reduce((a, b) => (b.id > (a ? a.id : 0) ? b : a), null);
  const user = authorizedBy || "You";
  const baseline = {
    id: Math.max(0, ...baselines.map((b) => b.id)) + 1,
    projectId: PROJECT_ID,
    version: nextBaselineVersion(latest && latest.version),
    status: EVIDENCE_BASELINE_STATUS.AUTHORIZED,
    purpose: purpose.trim(),
    items: selected.map((item) => ({
      evidenceId: item.id,
      displayId: item.displayId,
      name: item.name,
      version: item.version,
    })),
    createdBy: user,
    authorizedBy: user,
    authorizedAt: nowIso(),
  };
  baselines.push(baseline);
  return respond(clone(baseline));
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
 * @param {object} record – from getEvidence
 * @param {string} version – e.g. "1.1"
 */
export const downloadEvidenceManifest = async (record, version) => {
  const entry = (record.versions || []).find((v) => v.version === version);
  if (!entry) throw new Error(`Version ${version} was not found for ${record.displayId}.`);
  const header = ["Path", "Size (bytes)", "Extraction status", "Excluded", "Reason"];
  const rows = (entry.files || []).map((f) => [
    f.path,
    f.size,
    f.extractionStatus,
    f.isExcluded ? "Yes" : "No",
    f.exclusionReason || f.failureReason || "",
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  saveFile(new Blob([csv], { type: "text/csv" }), `${record.displayId}_v${version}_manifest.csv`);
};

/**
 * Download the original file / package of one evidence version (authorized users only –
 * the API checks the role). The mock has no stored files, so it explains that instead.
 * @param {object} record – from getEvidence
 * @param {string} version
 */
export const downloadEvidenceOriginal = async (record, version) => {
  if (!record.canDownloadOriginal) return fail("You are not authorized to download the original file.");
  return fail(
    `The original of ${record.displayId} v${version} is stored on the server; download works once the evidence API is connected.`
  );
};
