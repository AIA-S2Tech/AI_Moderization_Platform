// Certified Knowledge Repository service (S3-60, S3-67).
// Library rows and the viewer's document come from the certified items API
// (GET /api/projects/:projectId/certified-items, through repository.service.js).
// The viewer's own detail and download endpoints are S3-68 (backend); until they are merged,
// getCertifiedDocument reads the item from the list, which has no approved use, limitations,
// file size or download – those show "—" and Download stays off (canDownload false).
// The viewer's history dialogs (S3-73) get their own APIs with S3-76 (backend); until S3-81
// connects them, they show only what the certified item itself records (its certification).

import { CERTIFIED_STATUS } from "../config/certified";
import { getCapabilityLabel } from "../config/repositories";
import { getRepositoryItems } from "./repository.service";

// The project the repositories belong to (no project picker yet), as in repository.service.js.
const PROJECT_ID = Number(process.env.REACT_APP_PROJECT_ID || 1);

export const getCertifiedProjectId = () => PROJECT_ID;

// "v1.1" → "1.1" (the library shows the plain number, as in the design).
const plainVersion = (version) => (version ? String(version).replace(/^v/i, "") : "");

/**
 * The project's certified documents.
 * @returns {Promise<{ id, name, area, version, status }[]>}
 */
export const listCertifiedDocuments = async () => {
  const items = await getRepositoryItems("certified");
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    area: getCapabilityLabel(item.capability),
    version: plainVersion(item.version),
    status: "CERTIFIED",
  }));
};

/**
 * One certified document for the viewer (S3-67).
 * @param {number|string} itemId – certified item id (from the library row)
 * @returns {Promise<{ id, name, version, status, certifiedByName, certifiedAt, approvedUse,
 *   limitations, fileName, fileType, sizeBytes, canDownload }>}
 * @throws Error "Certified document not found" (status 404) for an unknown id
 */
export const getCertifiedDocument = async (itemId) => {
  const items = await getRepositoryItems("certified");
  const item = items.find((row) => String(row.id) === String(itemId));
  if (!item) {
    const error = new Error("This certified document does not exist or is no longer available.");
    error.status = 404;
    throw error;
  }
  return {
    id: item.id,
    name: item.name,
    version: plainVersion(item.version),
    status: item.status || CERTIFIED_STATUS.CERTIFIED,
    certifiedByName: item.approver || null,
    certifiedAt: item.certifiedDate || null,
    approvedUse: item.approvedUse || null,
    limitations: item.limitations || null,
    fileName: item.name,
    fileType: item.fileType || null,
    sizeBytes: item.sizeBytes ?? null,
    canDownload: false, // download endpoint comes with S3-68
  };
};

/**
 * Review & certification history of one certified version, newest first (S3-73) –
 * HistoryTimeline items. Until S3-81 (API S3-76): only the certification itself.
 * @param {object} doc – from getCertifiedDocument
 * @returns {Promise<{ items: { id, person, date, decision, details }[] }>}
 */
export const getCertificationHistory = async (doc) => ({
  items: [
    {
      id: `certified-${doc.id}`,
      person: doc.certifiedByName || "—",
      date: doc.certifiedAt,
      decision: "Certified",
      details: `Version ${doc.version}`,
    },
  ],
});

/**
 * Evidence & execution history of one certified version (S3-73): where it came from
 * (TraceabilityPanel lines) and its execution history (HistoryTimeline items).
 * Until S3-81 (API S3-76) nothing is recorded here, so the lines show "—".
 * @param {object} doc – from getCertifiedDocument
 * @returns {Promise<{ traceability: { execution, prompt, evidence, parent }, items: object[] }>}
 */
export const getEvidenceExecutionHistory = async (doc) => ({
  traceability: { execution: null, prompt: null, evidence: null, parent: null },
  items: [],
});
