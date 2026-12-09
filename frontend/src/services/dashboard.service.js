// Dashboard service (T-29, API S2-18).
// The only way the dashboard gets its data: one call to the dashboard summary API (S2-17)
//   GET /api/projects/:projectId/dashboard
// returned in the shapes the dashboard components use (labels, not codes). With
// REACT_APP_USE_MOCKS=true it returns the mock data instead (services/apiClient.js).

import { dashboardMock } from "../mocks/dashboard";
import { toMetricValues, toStatusLabel, toWorkspaceKey } from "../utils/apiFormat";
import { USE_MOCKS, apiGet, projectPath } from "./apiClient";
import { getWorkspaces } from "./workspace.service";
import { getProjectProgress } from "./scope.service";

// ── API → UI shapes ─────────────────────────────────────────────────────

const toProjectContext = (context = {}) => ({
  ...context,
  status: toStatusLabel(context.status),
  maturity: context.maturity || [],
});

// Capability Progress / workspace cards: the live values of each workspace.
const toWorkspaceRow = (row) => ({
  id: toWorkspaceKey(row.capability),
  status: toStatusLabel(row.status),
  percentComplete: row.percentComplete,
  validationPercent: row.validationPercent,
  openIssues: row.openIssues,
});

// Same shape as scope.service getProjectProgress(): the scope applied to the rows (S2-11).
// Without an active scope there are no per-workspace rows, so the live values show
// as they are instead of every workspace being marked Out of Scope.
const toProgress = (progress = {}, rows = []) => ({
  scopeVersion: progress.scopeVersion || null,
  completed: progress.completed || 0,
  total: progress.total || 0,
  percent: progress.percent || 0,
  workspaces: progress.scopeVersion
    ? rows.map((row) => ({
        capability: toWorkspaceKey(row.capability),
        step: row.step,
        label: row.name,
        inScope: row.inScope,
        completed: row.completed,
        total: row.total,
        percent: row.percentComplete,
      }))
    : [],
});

const toSummary = (data) => ({
  projectContext: toProjectContext(data.projectContext),
  lastUpdated: data.lastUpdated,
  keyMetrics: toMetricValues(data.keyMetrics),
  quickAccessCounts: { smeTasks: 0, issues: 0, ...data.quickAccessCounts },
  repositories: data.repositories || {},
  workspaces: (data.capabilities || []).map(toWorkspaceRow),
  progress: toProgress(data.progress, data.capabilities || []),
});

// ── Mock data (REACT_APP_USE_MOCKS=true) ────────────────────────────────

const getMockSummary = async () => {
  const [workspaces, progress] = await Promise.all([getWorkspaces(), getProjectProgress()]);
  return {
    ...dashboardMock,
    projectContext: { ...dashboardMock.projectContext, maturity: [...dashboardMock.projectContext.maturity] },
    keyMetrics: { ...dashboardMock.keyMetrics },
    quickAccessCounts: { ...dashboardMock.quickAccessCounts },
    repositories: Object.fromEntries(
      Object.entries(dashboardMock.repositories).map(([key, value]) => [key, { ...value }])
    ),
    workspaces,
    progress,
  };
};

// ── Public API ──────────────────────────────────────────────────────────

/**
 * Everything the Project Workspace Dashboard shows.
 * @returns {Promise<{
 *   projectContext: object,          // ProjectContextBar
 *   lastUpdated: string,             // UTC timestamp of the key metrics
 *   keyMetrics: object,              // { [metricId]: value } – ids from config/dashboardMetrics.js
 *   quickAccessCounts: object,       // { smeTasks, issues }
 *   repositories: object,            // { evidence|artifacts|certified: { count, lastUpdated } }
 *   workspaces: object[],            // [{ id, status, percentComplete, validationPercent, openIssues }]
 *   progress: object                 // { scopeVersion, completed, total, percent, workspaces: [...] }
 * }>}
 */
export const getDashboardSummary = async () => {
  if (USE_MOCKS) return getMockSummary();
  return toSummary(await apiGet(projectPath("/dashboard")));
};
