// Scope progress helpers (S2-11).
// Applies the project scope (scope.service getProjectProgress) to the workspace rows
// on Home, so the Methodology Workspaces cards and the Capability Progress table
// show the same thing: % and status from in-scope deliverables only, and
// out-of-scope workspaces marked as such.

// Workspace status from its in-scope deliverables: none complete → Not Started,
// some → In Progress, all → Complete.
export const getScopeStatus = ({ completed, total }) => {
  if (total > 0 && completed === total) return "Complete";
  if (completed > 0) return "In Progress";
  return "Not Started";
};

/**
 * One workspace's live values with the scope applied.
 * Without progress (no scope loaded) the live values are returned unchanged.
 * @param {object} live      – workspace.service row { status, percentComplete, ... }
 * @param {object} [scope]   – getProjectProgress().workspaces row for the same capability
 * @returns {object} { ...live, status, percentComplete, isOutOfScope, detail }
 */
export const applyScope = (live = {}, scope) => {
  if (!scope) return { ...live, isOutOfScope: false };
  if (!scope.inScope) {
    return { ...live, status: "Out of Scope", percentComplete: null, isOutOfScope: true };
  }
  return {
    ...live,
    status: getScopeStatus(scope),
    percentComplete: scope.percent,
    isOutOfScope: false,
    detail: `${scope.completed} of ${scope.total} deliverables complete`,
  };
};

/** { [capability]: scope row } from a getProjectProgress() result. */
export const scopeByCapability = (progress) =>
  Object.fromEntries((progress?.workspaces || []).map((w) => [w.capability, w]));
