// API value helpers (S2-18).
// The APIs send codes (IN_PROGRESS, EVIDENCE_COVERAGE_PCT, legacy-discovery); the UI
// uses labels ("In Progress"), stat ids (evidenceCoverage) and workspace keys
// (legacyDiscovery). The services convert with these, so components never see codes.

import { STATUS_CONFIG } from "../config/statusConfig";

const titleCase = (text) => text.replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Status code → the label StatusBadge knows: IN_PROGRESS → "In Progress",
 * OUT_OF_SCOPE → "Out of Scope", PENDING_SME → "Pending SME". null stays null.
 */
export const toStatusLabel = (code) => {
  if (code == null || code === "") return null;
  const text = String(code).replace(/_/g, " ").trim().toLowerCase();
  return STATUS_CONFIG[text]?.label || titleCase(text);
};

// Unit endings the metric keys may carry: EVIDENCE_COVERAGE_PCT, AI_PROCESSING_COST_USD.
const UNIT_SUFFIX = /(Pct|Percent|Count|Usd)$/;

/** RULES_EXTRACTED or rulesExtracted → rulesExtracted. */
const toCamel = (key) => {
  if (!/[_\s-]/.test(key) && key !== key.toUpperCase()) return key; // already camelCase
  const [first, ...rest] = key.toLowerCase().split(/[_\s-]+/);
  return first + rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
};

/**
 * Metric values keyed by the stat ids in config (dashboardMetrics.js, workspaces.js).
 * Each value is kept under the camelCase key and, when the key ends in a unit, also
 * without it: EVIDENCE_COVERAGE_PCT → evidenceCoverage, HUMAN_REVIEW_HOURS → humanReviewHours.
 * @param {object} [values] – { metric key: value } from the API
 */
export const toMetricValues = (values) => {
  const result = {};
  Object.entries(values || {}).forEach(([key, value]) => {
    const camel = toCamel(key);
    result[camel] = value;
    const withoutUnit = camel.replace(UNIT_SUFFIX, "");
    if (withoutUnit && !(withoutUnit in result)) result[withoutUnit] = value;
  });
  return result;
};

/** Workspace key → capability code: aiCodeTransformation → ai-code-transformation. */
export const toCapabilityCode = (workspaceKey) => workspaceKey.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Capability code → workspace key: legacy-discovery → legacyDiscovery. */
export const toWorkspaceKey = (capabilityCode) =>
  capabilityCode.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

/** "v1.2" → "1.2" (the tables show the number only); null → "—". */
export const toVersionNumber = (label) => (label ? String(label).replace(/^v/i, "") : "—");
