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
  INTAKE_DECISION_STATUS,
  getEvidenceCategoryLabel,
  getEvidenceStatusLabel,
} from "../config/evidence";
import { REPOSITORY_KEYS, formatDisplayId } from "../config/repositories";

// The project the repository belongs to – same rule as services/repository.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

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

const projectItems = () => items.filter((item) => item.projectId === PROJECT_ID);
const findItem = (id) => projectItems().find((item) => item.id === Number(id));
const nowIso = () => new Date().toISOString();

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
 * One evidence item with its versions and intake review history – Screen 3.
 * @param {number} id
 */
export const getEvidence = async (id) => {
  const item = findItem(id);
  return item ? respond(toRecord(item)) : fail("This evidence item was not found in the project.");
};

/**
 * Upload evidence, or a new version of an existing item (parentId). Upload does not
 * authorize AI use: the item is saved as Pending Review. A new version keeps the earlier
 * versions and needs its own intake approval.
 * @param {{ name: string, category: string, version: string, provenance?: string,
 *           description?: string, limitations?: string, fileName: string,
 *           uploadedBy?: string, parentId?: number }} upload – category is a code, e.g. SOURCE_CODE
 * @returns {Promise<object>} the saved record
 */
export const uploadEvidence = async (upload) => {
  const { name, category, version, fileName, parentId } = upload || {};
  if (!fileName) return fail("Choose a file or ZIP package to upload.");
  if (!name || !name.trim()) return fail("Enter an evidence name.");
  if (!EVIDENCE_CATEGORIES.some((c) => c.value === category)) return fail("Choose a category.");
  if (!version || !version.trim()) return fail("Enter a version.");

  const uploadedAt = nowIso();
  const uploadedBy = upload.uploadedBy || "You";
  const newVersion = {
    version: version.trim(),
    status: EVIDENCE_STATUS.PENDING_REVIEW,
    fileName,
    uploadedBy,
    uploadedAt,
    isCurrent: true,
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
      description: upload.description ?? item.description,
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
    description: upload.description || "",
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
 * @param {{ evidenceIds: number[], decision: "APPROVED"|"ON_HOLD"|"REJECTED",
 *           checklist: object, limitations?: string, reason?: string, reviewer?: string }} review
 * @returns {Promise<object[]>} the updated records
 */
export const reviewEvidence = async (review) => {
  const { evidenceIds = [], decision, checklist = {}, limitations = "", reason = "" } = review || {};
  if (!INTAKE_DECISION_STATUS[decision]) return fail("Choose a review decision.");
  if (DECISIONS_NEEDING_REASON.includes(decision) && !reason.trim()) {
    return fail("Enter a reason for placing evidence on hold or rejecting it.");
  }
  const targets = evidenceIds.map(findItem);
  if (!targets.length || targets.some((item) => !item)) return fail("Select the evidence items to review.");

  const reviewedAt = nowIso();
  const bulkBatchId = targets.length > 1 ? `batch-${Date.now()}` : null;
  targets.forEach((item) => {
    const status = INTAKE_DECISION_STATUS[decision];
    item.status = status;
    const current = item.versions.find((v) => v.isCurrent);
    if (current) current.status = status;
    item.reviews.unshift({
      decision,
      reviewer: review.reviewer || "You",
      reviewedAt,
      version: item.version,
      checklist: clone(checklist),
      limitations,
      reason: reason.trim() || null,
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
 * Authorize a new evidence baseline: a fixed list of Approved for Use versions.
 * Earlier baselines are never changed.
 * @param {{ evidenceIds: number[], purpose?: string, authorizedBy?: string }} baseline
 * @returns {Promise<object>} the authorized baseline
 */
export const authorizeEvidenceBaseline = async ({ evidenceIds = [], purpose = "", authorizedBy } = {}) => {
  const selected = evidenceIds.map(findItem);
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
