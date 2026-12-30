// Certified Knowledge Repository service (S3-60).
// Library rows come from the certified items API (GET /api/projects/:projectId/certified-items,
// through repository.service.js), shaped for the library table (config/certified.js).

import { getCapabilityLabel } from "../config/repositories";
import { getRepositoryItems } from "./repository.service";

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
