// Project scope service (S2-01).
// The only way the scope screens get or change project / scope data. Returns mock
// data for now (mocks/scope.js); S2-20 swaps each body for the scope APIs (S2-27,
// S2-30, S2-31, S2-33). Function names, arguments and returned shapes stay the same.
// Already on the API (S2-18): getWorkspaceDeliverables (workspace Deliverables tab).
// On the API (S2-36, Screen 5): getScopeVersions, saveScopeProposal, authorizeScopeVersion,
// checkScopeDraftDependencies.
//
// Every function is async (returns a Promise), exactly like the real API will be.

import {
  deliverableStatusMock,
  projectLeadsMock,
  projectMock,
  scopeVersionsMock,
} from "../mocks/scope";
import {
  DELIVERABLES,
  METHODOLOGY_VERSIONS,
  findMissingPrerequisites,
  getActionsInScope,
  getCapabilitiesInScope,
  getDeliverable,
  getDeliverablesByCapability,
} from "../config/methodology";
import { todayDate } from "../utils/date";
import { toCapabilityCode, toStatusLabel } from "../utils/apiFormat";
import { USE_MOCKS, apiGet, apiPost, projectPath } from "./apiClient";

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) =>
  new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

const clone = (value) => JSON.parse(JSON.stringify(value));

// In-memory copies so drafts saved during a session stick until the page is reloaded.
let project = clone(projectMock);
let scopeVersions = clone(scopeVersionsMock);
const deliverableStatus = { ...deliverableStatusMock };

const activeVersion = () => scopeVersions.find((v) => v.status === "Active") || null;
const draftVersion = () => scopeVersions.find((v) => v.status === "Draft") || null;

// "3 / 5 workspaces | 8 / 13 deliverables"
const counts = (deliverableIds) => ({
  workspaces: getCapabilitiesInScope(deliverableIds).length,
  totalWorkspaces: getDeliverablesByCapability().length,
  deliverables: deliverableIds.length,
  totalDeliverables: DELIVERABLES.length,
});

const withCounts = (version) => version && { ...clone(version), ...counts(version.deliverableIds) };

// ── Project & methodology ──────────────────────────────────────────────

/** The current project's details (concept 1). */
export const getProject = async () => respond(clone(project));

/** Save project details, e.g. Save draft on Create project. */
export const updateProject = async (changes) => {
  project = { ...project, ...changes };
  return respond(clone(project));
};

// ── Create project (setup wizard, S2-07) ───────────────────────────────
// The project being created. Kept until it is activated (S2-12), so going back a
// step keeps what was entered. Real API: POST / PUT /api/projects (S2-30).
let setupDraft = null;

/** The project being created, or null when nothing has been saved yet. */
export const getProjectSetupDraft = async () => respond(setupDraft && clone(setupDraft));

/**
 * Save the new project as a Draft (Save draft / Configure scope on step 1, and the
 * selected deliverables on step 2). Merges `changes` into what was saved before.
 */
export const saveProjectSetupDraft = async (changes) => {
  setupDraft = { id: "new-project", deliverableIds: [], ...setupDraft, ...changes, status: "Draft" };
  return respond(clone(setupDraft));
};

/**
 * Activate the project being created (Review & activate, S2-12): creates scope v1.0
 * as the Active scope, makes the project Active and clears the setup draft.
 * Rejects when nothing is selected or a required prerequisite is missing.
 * Real API: POST /api/projects/{id}/activate (S2-30 / S2-33).
 * @returns {Promise<object>} the activated project
 */
export const activateProjectSetup = async () => {
  const ids = setupDraft?.deliverableIds || [];
  if (!ids.length) throw new Error("Select at least one deliverable before activating.");
  if (findMissingPrerequisites(ids).some((m) => m.required)) {
    throw new Error("Add the required inputs before activating.");
  }

  const { client, name, system, methodologyVersion, leadId } = setupDraft;
  project = { id: project.id + 1, client, name, system, methodologyVersion, leadId, status: "Active" };
  const lead = projectLeadsMock.find((l) => l.id === leadId)?.name || null;
  scopeVersions = [
    {
      id: "scope-v1.0",
      version: "v1.0",
      title: "Initial baseline",
      status: "Active",
      summary: "",
      deliverableIds: [...ids],
      reason: "Initial project scope",
      effectiveDate: new Date().toISOString().slice(0, 10),
      requestedBy: "Project Lead",
      authorizedBy: lead,
    },
  ];
  // A new project has no work yet – every in-scope deliverable starts Not Started.
  Object.keys(deliverableStatus).forEach((id) => delete deliverableStatus[id]);
  setupDraft = null;
  return respond(clone(project));
};

/** People with the LEAD role – Project lead picker. */
export const getProjectLeads = async () => respond(clone(projectLeadsMock));

/** Methodology versions, e.g. { status: "Published" } for the Create project picker. */
export const getMethodologyVersions = async ({ status } = {}) =>
  respond(clone(METHODOLOGY_VERSIONS.filter((v) => !status || v.status === status)));

/**
 * Deliverables of a methodology version grouped by workspace, with their actions
 * and prerequisites (concept 2 cards).
 */
export const getMethodologyDeliverables = async () => respond(clone(getDeliverablesByCapability()));

// ── Scope ──────────────────────────────────────────────────────────────

// Scope version from the API → the shape the scope screens use (labels, user names).
const toScopeVersion = (row) => ({
  id: row.id,
  version: row.version,
  title: row.title,
  status: toStatusLabel(row.status), // DRAFT → "Draft", ACTIVE → "Active", SUPERSEDED → "Superseded"
  deliverableIds: row.deliverableIds,
  reason: row.reason || "",
  effectiveDate: row.effectiveDate,
  requestedBy: row.requestedByName,
  authorizedBy: row.authorizedByName,
  workspaces: row.workspaces,
  totalWorkspaces: row.totalWorkspaces,
  deliverables: row.deliverables,
  totalDeliverables: row.totalDeliverables,
});

/** Active scope and the open draft (null when there is none), each with counters. */
export const getProjectScope = async () =>
  respond({ active: withCounts(activeVersion()), draft: withCounts(draftVersion()) });

/**
 * Every scope version, newest last (concept 5 history).
 * API: GET /api/projects/:projectId/scope/versions (S2-33).
 */
export const getScopeVersions = async () => {
  if (!USE_MOCKS) {
    const { data } = await apiGet(projectPath("/scope/versions"));
    return data.map(toScopeVersion);
  }
  return respond(scopeVersions.map(withCounts));
};

/**
 * Save the selected deliverables as the draft scope (Save draft on concept 2).
 * Creates the draft from the active scope's numbering when there is none.
 */
export const saveScopeDraft = async (deliverableIds) => {
  const ids = deliverableIds.filter((id) => getDeliverable(id));
  let draft = draftVersion();
  if (!draft) {
    const next = scopeVersions.length;
    draft = {
      id: `scope-v1.${next}`,
      version: `v1.${next}`,
      title: "Proposed change",
      status: "Draft",
      summary: "",
      reason: "",
      effectiveDate: null,
      requestedBy: "Project Lead",
      authorizedBy: null,
    };
    scopeVersions = [...scopeVersions, draft];
  }
  draft.deliverableIds = ids;
  return respond(withCounts(draft));
};

/**
 * Save the proposal of the draft scope (Save proposal on concept 5, S2-24).
 * API: POST /api/projects/:projectId/scope/draft/submit (S2-33) – saves it on the open draft.
 * @param {{ reason: string }} changes
 */
export const saveScopeProposal = async (versionId, { reason }) => {
  if (!USE_MOCKS) return toScopeVersion(await apiPost(projectPath("/scope/draft/submit"), { reason }));
  const draft = draftVersion();
  if (draft?.id !== versionId) throw new Error("Only a Draft scope can be changed.");
  draft.reason = reason;
  return respond(withCounts(draft));
};

/**
 * Authorize the draft scope (S2-26): it becomes Active and the previous one Superseded.
 * Earlier versions and deliverable statuses are kept. Rejects while a required
 * prerequisite is missing.
 * API: POST /api/projects/:projectId/scope/versions/:versionId/authorize (S2-33) – the
 * signed-in user is recorded as Authorized by; only the project lead / an approver may.
 * @param {{ authorizedBy: string }} details – mock data only
 */
export const authorizeScopeVersion = async (versionId, { authorizedBy }) => {
  if (!USE_MOCKS) {
    return toScopeVersion(await apiPost(projectPath(`/scope/versions/${encodeURIComponent(versionId)}/authorize`)));
  }
  const draft = draftVersion();
  if (draft?.id !== versionId) throw new Error("Only a Draft scope can be authorized.");
  const { blocking } = await checkScopeDependencies(draft.deliverableIds);
  if (blocking) throw new Error("Add the required inputs before authorizing.");
  const previous = activeVersion();
  if (previous) previous.status = "Superseded";
  Object.assign(draft, { status: "Active", authorizedBy, effectiveDate: todayDate() });
  return respond(withCounts(draft));
};

/**
 * Dependency check (concept 2, S2-10): prerequisites of the selected deliverables that
 * are not selected. Ones already complete in the project count as satisfied – an
 * existing validated artifact may satisfy a prerequisite. A project still being
 * created (isNewProject) has no artifacts yet, so nothing is satisfied that way.
 * @param {string[]} deliverableIds
 * @param {{ isNewProject?: boolean }} [options]
 * @returns {Promise<{ missing: object[], satisfied: object[], blocking: boolean }>}
 *   missing / satisfied: [{ deliverableId, prerequisiteId, required }]
 */
export const checkScopeDependencies = async (deliverableIds, { isNewProject = false } = {}) => {
  const complete = isNewProject
    ? []
    : Object.keys(deliverableStatus).filter((id) => deliverableStatus[id] === "Complete");
  const unselected = findMissingPrerequisites(deliverableIds);
  const missing = findMissingPrerequisites(deliverableIds, complete);
  const satisfied = unselected.filter(
    (u) => !missing.some((m) => m.deliverableId === u.deliverableId && m.prerequisiteId === u.prerequisiteId)
  );
  return respond({ missing, satisfied, blocking: missing.some((m) => m.required) });
};

/**
 * Dependency check of the SAVED draft scope – Review & authorize on concept 5 (S2-36).
 * API: POST /api/projects/:projectId/scope/draft/check (S2-27).
 * @param {string[]} deliverableIds – the draft's deliverables (mock data only)
 * @returns {Promise<{ missing: object[], satisfied: object[], blocking: boolean }>}
 */
export const checkScopeDraftDependencies = async (deliverableIds) => {
  if (USE_MOCKS) return checkScopeDependencies(deliverableIds);
  const { missing, satisfied } = await apiPost(projectPath("/scope/draft/check"));
  return { missing, satisfied, blocking: missing.some((m) => m.required) };
};

// ── Progress (concepts 3 & 4) ──────────────────────────────────────────

/**
 * One workspace's deliverables: in scope with status, or out of scope (concept 4).
 * API: GET /api/projects/:projectId/workspaces/:capabilityCode/deliverables (S2-31).
 * @param {string} capability – workspace key, e.g. "modernizationAssessment"
 * @returns {Promise<{ capability, scopeVersion, inScopeCount, total,
 *                     deliverables: [{ id, name, inScope, status }] }>}
 *   status: "Not Started" | "In Progress" | "Complete", "Out of Scope" when out of scope.
 * Mock data only (REACT_APP_USE_MOCKS=true) also has the approved actions the scope allows,
 * used by the mock workspace service; with the API they come from the workspace API:
 *   enabledActionIds : actions used by at least one in-scope deliverable
 *   disabledActions  : actions ONLY out-of-scope deliverables use (S2-14) –
 *                      [{ actionId, deliverables: [name] }]
 */
export const getWorkspaceDeliverables = async (capability) => {
  if (!USE_MOCKS) {
    const data = await apiGet(projectPath(`/workspaces/${encodeURIComponent(toCapabilityCode(capability))}/deliverables`));
    return {
      capability,
      scopeVersion: data.scopeVersion,
      inScopeCount: data.inScopeCount,
      total: data.total,
      deliverables: data.deliverables.map((d) => ({
        id: d.id,
        name: d.name,
        inScope: d.inScope,
        status: d.inScope ? toStatusLabel(d.status) : "Out of Scope",
      })),
    };
  }
  const inScope = new Set(activeVersion()?.deliverableIds || []);
  const deliverables = DELIVERABLES.filter((d) => d.capability === capability).map((d) => ({
    id: d.id,
    name: d.name,
    inScope: inScope.has(d.id),
    status: inScope.has(d.id) ? deliverableStatus[d.id] || "Not Started" : "Out of Scope",
  }));
  const enabledActionIds = getActionsInScope([...inScope]);
  const usedBy = {}; // actionId → names of the deliverables that use it
  DELIVERABLES.forEach((d) => d.actions.forEach((a) => (usedBy[a] = [...(usedBy[a] || []), d.name])));
  const disabledActions = Object.keys(usedBy)
    .filter((actionId) => !enabledActionIds.has(actionId))
    .map((actionId) => ({ actionId, deliverables: usedBy[actionId] }));
  return respond({
    capability,
    scopeVersion: activeVersion()?.version || null,
    inScopeCount: deliverables.filter((d) => d.inScope).length,
    total: deliverables.length,
    deliverables,
    enabledActionIds: [...enabledActionIds],
    disabledActions,
  });
};

/**
 * Project progress from in-scope deliverables only (out of scope excluded):
 * overall "5 / 8 (62.5%)" and per workspace "3 of 3 deliverables complete".
 */
export const getProjectProgress = async () => {
  const inScopeIds = activeVersion()?.deliverableIds || [];
  const isComplete = (id) => deliverableStatus[id] === "Complete";
  const workspaces = getDeliverablesByCapability().map(({ capability, step, label, deliverables }) => {
    const ids = deliverables.map((d) => d.id).filter((id) => inScopeIds.includes(id));
    const completed = ids.filter(isComplete).length;
    return {
      capability,
      step,
      label,
      inScope: ids.length > 0,
      completed,
      total: ids.length,
      percent: ids.length ? Math.round((completed / ids.length) * 100) : null,
    };
  });
  const completed = inScopeIds.filter(isComplete).length;
  return respond({
    scopeVersion: activeVersion()?.version || null,
    completed,
    total: inScopeIds.length,
    percent: inScopeIds.length ? Math.round((completed / inScopeIds.length) * 1000) / 10 : 0,
    workspaces,
  });
};
