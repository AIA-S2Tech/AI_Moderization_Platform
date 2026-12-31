// Workspace service (T-13, API S2-18).
// The only way pages / templates get workspace data. Calls the workspace APIs (S2-16):
//   GET  /api/projects/:projectId/workspaces/:capabilityCode
//   POST /api/projects/:projectId/workspaces/:capabilityCode/actions/:actionId/run
// Certified inputs of an action (S3-75) come from the certified items list for now
// (repository.service.js); S3-81 switches them to the action's certified-inputs API (S3-69).
// and returns the shapes the components use (labels, not codes). With
// REACT_APP_USE_MOCKS=true it returns the mock data instead (services/apiClient.js).
//
// Every function is async (returns a Promise).

import { workspaceMocks } from "../mocks/workspaces";
import { getCapabilityLabel } from "../config/repositories";
import { WORKSPACE_ROUTES } from "../config/routes";
import { todayDate } from "../utils/date";
import { toCapabilityCode, toMetricValues, toStatusLabel, toVersionNumber } from "../utils/apiFormat";
import { USE_MOCKS, apiGet, apiPost, projectPath } from "./apiClient";
import { getRepositoryItems } from "./repository.service";
import { getWorkspaceDeliverables } from "./scope.service";

const workspacePath = (workspaceId, path = "") =>
  projectPath(`/workspaces/${encodeURIComponent(toCapabilityCode(workspaceId))}${path}`);

// ── API → UI shapes ─────────────────────────────────────────────────────

const toArtifact = (a) => ({
  id: a.id,
  name: a.name,
  type: a.typeLabel || toStatusLabel(a.type),
  version: toVersionNumber(a.version),
  status: a.statusLabel || toStatusLabel(a.status),
  updated: a.updated,
});

const toWorkspace = (workspaceId, ws) => ({
  id: workspaceId,
  status: toStatusLabel(ws.status),
  percentComplete: ws.percentComplete,
  completed: ws.completed,
  total: ws.total,
  validationPercent: ws.validationPercent,
  openIssues: ws.openIssues,
  openSmeTasks: ws.openSmeTasks,
  isOutOfScope: ws.status === "OUT_OF_SCOPE",
  // Actions the project scope disables: { actionId: [out-of-scope deliverables that use it] }.
  disabledActions: Object.fromEntries((ws.actions || []).filter((a) => !a.enabled).map((a) => [a.id, a.usedBy || []])),
  summary: toMetricValues(ws.summary),
  summaryAsOf: ws.summaryAsOf,
  recentArtifacts: (ws.recentArtifacts || []).map(toArtifact),
});

// ── Mock data (REACT_APP_USE_MOCKS=true) ────────────────────────────────

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) => new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

// In-memory copy so artifacts created by Run Action show up until the page is reloaded.
const store = Object.fromEntries(
  Object.entries(workspaceMocks).map(([id, ws]) => [
    id,
    { ...ws, summary: { ...ws.summary }, recentArtifacts: [...ws.recentArtifacts] },
  ])
);

const getStored = (workspaceId) => {
  const ws = store[workspaceId];
  if (!ws) throw new Error(`Unknown workspace "${workspaceId}"`);
  return ws;
};

// Copies so callers can never change the stored data by accident.
const copy = (id, ws) => ({
  id,
  ...ws,
  summary: { ...ws.summary },
  recentArtifacts: ws.recentArtifacts.map((a) => ({ ...a })),
});

// Mock scope (scope.service): out-of-scope workspace and disabled actions (S2-14, S2-34).
const mockScope = async (workspaceId) => {
  try {
    const scope = await getWorkspaceDeliverables(workspaceId);
    return {
      isOutOfScope: scope.total > 0 && scope.inScopeCount === 0,
      disabledActions: Object.fromEntries(scope.disabledActions.map((a) => [a.actionId, a.deliverables])),
    };
  } catch {
    return { isOutOfScope: false, disabledActions: {} };
  }
};

const getMockWorkspace = async (workspaceId) => {
  const ws = copy(workspaceId, getStored(workspaceId));
  return { ...ws, ...(await mockScope(workspaceId)) };
};

const runMockAction = (workspaceId, action) => {
  const ws = getStored(workspaceId);
  const artifact = {
    id: `${workspaceId}-${action.id}-${Date.now()}`,
    // "Generate System Overview" → "System Overview"
    name: action.label.replace(/^Generate\s+/i, ""),
    type: "Document",
    version: "0.1",
    status: "Generated",
    updated: todayDate(),
  };
  ws.recentArtifacts = [artifact, ...ws.recentArtifacts];
  return respond({ ...artifact });
};

// ── Public API ──────────────────────────────────────────────────────────

/**
 * One workspace's live data.
 * @param {string} workspaceId – key from config/routes.js WORKSPACE_ROUTES, e.g. "legacyDiscovery"
 * @returns {Promise<{ id, status, percentComplete, validationPercent, openIssues,
 *                     isOutOfScope, disabledActions, summary: object, recentArtifacts: object[] }>}
 *   status          : label, e.g. "In Progress", "Out of Scope"
 *   isOutOfScope    : no deliverable of the workspace is in the project scope (read-only, S2-34)
 *   disabledActions : { actionId: [deliverable names] } – actions the scope disables (S2-14)
 */
export const getWorkspace = async (workspaceId) => {
  if (USE_MOCKS) return getMockWorkspace(workspaceId);
  return toWorkspace(workspaceId, await apiGet(workspacePath(workspaceId)));
};

/**
 * All 5 workspaces in methodology order (UI kit demo). The dashboard gets its
 * capability rows from dashboard.service getDashboardSummary().
 * @returns {Promise<object[]>}
 */
export const getWorkspaces = async () => Promise.all(WORKSPACE_ROUTES.map((w) => getWorkspace(w.key)));

/**
 * Run an approved action: the API records the run and creates a new "Generated"
 * artifact in the workspace (no AI call yet). Rejects with the API's message when
 * the action is out of scope (409).
 * @param {string} workspaceId
 * @param {{ id: string, label: string }} action – from config/workspaces.js
 * @param {{ evidenceIds?: number[] }} [input] – evidence sent to the action
 * @returns {Promise<object>} the new artifact
 */
export const runWorkspaceAction = async (workspaceId, action, { evidenceIds } = {}) => {
  if (USE_MOCKS) return runMockAction(workspaceId, action);
  const body = evidenceIds ? { evidenceIds } : {};
  const result = await apiPost(workspacePath(workspaceId, `/actions/${encodeURIComponent(action.id)}/run`), body);
  return toArtifact(result.artifact);
};

/**
 * Certified versions an approved action can use as inputs (S3-75), by name.
 * Until S3-81 they come from the certified items list; the action's own API (S3-69) lists
 * only current versions – superseded and withdrawn ones are left out.
 * @returns {Promise<{ id, name, version, area }[]>} version is the plain number, e.g. "1.0"
 */
export const getCertifiedInputs = async () => {
  const items = await getRepositoryItems("certified");
  return items
    .map((item) => ({
      id: item.id,
      name: item.name,
      version: toVersionNumber(item.version),
      area: getCapabilityLabel(item.capability),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};
