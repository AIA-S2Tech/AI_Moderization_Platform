// Project scope service (S2-01, APIs S2-20).
// The only way the scope screens get or change project / scope data. Calls the project,
// methodology and scope APIs (S2-27, S2-30, S2-31, S2-33) and returns the shapes the pages
// use (labels, not codes). With REACT_APP_USE_MOCKS=true it returns the mock data
// (mocks/scope.js) instead.
//   On the API: Create project (S2-07), Configure scope + dependency check (S2-09, S2-10),
//   Review & activate (S2-12), Project Settings › Scope, workspace Deliverables tab.
//   Still mock: getScopeVersions, saveScopeProposal, authorizeScopeVersion (Scope History,
//   S2-36) and getProjectProgress (mock dashboard only).
//
// Every function is async (returns a Promise).

import {
  deliverableStatusMock,
  projectLeadsMock,
  projectMock,
  scopeVersionsMock,
} from "../mocks/scope";
import {
  DEFAULT_METHODOLOGY_VERSION,
  DELIVERABLES,
  METHODOLOGY_VERSIONS,
  findMissingPrerequisites,
  getActionsInScope,
  getCapabilitiesInScope,
  getDeliverable,
  getDeliverablesByCapability,
} from "../config/methodology";
import { todayDate } from "../utils/date";
import { toCapabilityCode, toStatusLabel, toWorkspaceKey } from "../utils/apiFormat";
import { USE_MOCKS, apiGet, apiRequest, getCurrentProjectId, projectPath, setCurrentProjectId } from "./apiClient";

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

// ── API helpers (S2-20) ────────────────────────────────────────────────

// The project being created (setup wizard) is a DRAFT project in the database. Its id is
// kept until it is activated, so the wizard can be left and continued later.
const SETUP_PROJECT_KEY = "setupProjectId";
const getSetupProjectId = () => localStorage.getItem(SETUP_PROJECT_KEY);
const setSetupProjectId = (id) =>
  id == null ? localStorage.removeItem(SETUP_PROJECT_KEY) : localStorage.setItem(SETUP_PROJECT_KEY, String(id));

const projectUrl = (projectId, path = "") => `/projects/${encodeURIComponent(projectId)}${path}`;

// Methodology versions keyed by label: the pages use the label ("v1.0"), the API the id.
let versionsCache = null;
const loadVersions = async () => {
  if (!versionsCache) {
    const { data } = await apiGet("/methodology-versions");
    versionsCache = data.map((v) => ({ id: v.version, versionId: v.id, label: v.version, status: toStatusLabel(v.status) }));
  }
  return versionsCache;
};
const versionIdOf = async (label) => (await loadVersions()).find((v) => v.id === label)?.versionId ?? null;

const toProject = (p) => ({
  id: p.id,
  code: p.code,
  client: p.client || "",
  name: p.name,
  system: p.system || "",
  methodologyVersion: p.methodologyVersion || "",
  leadId: p.leadId == null ? "" : String(p.leadId), // the lead picker works with strings
  leadName: p.leadName,
  status: toStatusLabel(p.status),
});

const toScopeVersion = (v) =>
  v && {
    id: v.id,
    version: v.version,
    title: v.title,
    status: toStatusLabel(v.status),
    reason: v.reason || "",
    effectiveDate: v.effectiveDate,
    deliverableIds: v.deliverableIds,
    workspaces: v.workspaces,
    totalWorkspaces: v.totalWorkspaces,
    deliverables: v.deliverables,
    totalDeliverables: v.totalDeliverables,
  };

// Create project form → API body (methodology label → id, lead id → number).
const toProjectBody = async (changes) => {
  const body = {};
  ["client", "name", "system"].forEach((key) => {
    if (key in changes) body[key] = changes[key];
  });
  if ("methodologyVersion" in changes) {
    body.methodologyVersionId = changes.methodologyVersion ? await versionIdOf(changes.methodologyVersion) : null;
  }
  if ("leadId" in changes) body.leadId = changes.leadId ? Number(changes.leadId) : null;
  return body;
};

const api = {
  getProject: async () => toProject(await apiGet(projectPath())),

  getProjectSetupDraft: async () => {
    const id = getSetupProjectId();
    if (!id) return null;
    let projectData;
    try {
      projectData = await apiGet(projectUrl(id));
    } catch (err) {
      if (err.status === 404) {
        setSetupProjectId(null);
        return null;
      }
      throw err;
    }
    // Activated (or closed) since – the setup is finished.
    if (projectData.status !== "DRAFT") {
      setSetupProjectId(null);
      return null;
    }
    const scope = await apiGet(projectUrl(id, "/scope"));
    return { ...toProject(projectData), deliverableIds: scope.draft?.deliverableIds || [] };
  },

  saveProjectSetupDraft: async (changes) => {
    let id = getSetupProjectId();
    const body = await toProjectBody(changes);
    if (Object.keys(body).length) {
      const saved = id
        ? await apiRequest(projectUrl(id), { method: "PATCH", body })
        : await apiRequest("/projects", { method: "POST", body });
      id = saved.id;
      setSetupProjectId(id);
    }
    if (changes.deliverableIds) {
      if (!id) throw new Error("Enter the project details first.");
      await apiRequest(projectUrl(id, "/scope/draft"), { method: "PUT", body: { deliverableIds: changes.deliverableIds } });
    }
    return api.getProjectSetupDraft();
  },

  // Activation = authorize the first scope (S2-33): it becomes v1.0 Active and the
  // project Active. Only the project lead (or an approver) may do it – otherwise the API
  // refuses (403) and its message is shown.
  activateProjectSetup: async () => {
    const draft = await api.getProjectSetupDraft();
    if (!draft) throw new Error("Enter the project details first.");
    if (!draft.deliverableIds.length) throw new Error("Select at least one deliverable before activating.");
    await apiRequest(projectUrl(draft.id, "/scope/draft/submit"), {
      method: "POST",
      body: { reason: "Initial project scope", title: "Initial baseline" },
    });
    const scope = await apiGet(projectUrl(draft.id, "/scope"));
    await apiRequest(projectUrl(draft.id, `/scope/versions/${scope.draft.id}/authorize`), { method: "POST", body: {} });
    setSetupProjectId(null);
    setCurrentProjectId(draft.id); // Home and the workspaces now show the new project
    return toProject(await apiGet(projectUrl(draft.id)));
  },

  getProjectLeads: async () => {
    const { data } = await apiGet("/projects/lead-options");
    return data.map((u) => ({ id: String(u.id), name: u.name }));
  },

  getMethodologyVersions: async ({ status } = {}) =>
    (await loadVersions()).filter((v) => !status || v.status === status).map((v) => ({ ...v })),

  getMethodologyDeliverables: async ({ methodologyVersion } = {}) => {
    const versionId = await versionIdOf(methodologyVersion || DEFAULT_METHODOLOGY_VERSION);
    if (versionId == null) throw new Error(`Unknown methodology version "${methodologyVersion}"`);
    const { data } = await apiGet(`/methodology-versions/${versionId}/deliverables`);
    return data.map((w) => ({
      capability: toWorkspaceKey(w.capability),
      step: w.step,
      label: w.label,
      deliverables: w.deliverables.map((d) => ({
        id: d.id,
        name: d.name,
        description: d.description,
        capability: toWorkspaceKey(w.capability),
        actions: d.actions,
        prerequisites: d.prerequisites.map((p) => ({ id: p.id, required: p.required })),
      })),
    }));
  },

  getProjectScope: async () => {
    const scope = await apiGet(projectPath("/scope"));
    return { active: toScopeVersion(scope.active), draft: toScopeVersion(scope.draft) };
  },

  saveScopeDraft: async (deliverableIds) =>
    toScopeVersion(await apiRequest(projectPath("/scope/draft"), { method: "PUT", body: { deliverableIds } })),

  // Checks the selection as it is on screen, without saving it (S2-27 / S2-20).
  checkScopeDependencies: async (deliverableIds, { isNewProject = false } = {}) => {
    const projectId = isNewProject ? getSetupProjectId() : getCurrentProjectId();
    const { missing, satisfied } = await apiRequest(projectUrl(projectId, "/scope/draft/check"), {
      method: "POST",
      body: { deliverableIds },
    });
    return { missing, satisfied, blocking: missing.some((m) => m.required) };
  },
};

// ── Project & methodology ──────────────────────────────────────────────

/** The current project's details (concept 1). */
export const getProject = async () => (USE_MOCKS ? respond(clone(project)) : api.getProject());

/** Save project details, e.g. Save draft on Create project. */
export const updateProject = async (changes) => {
  project = { ...project, ...changes };
  return respond(clone(project));
};

// ── Create project (setup wizard, S2-07) ───────────────────────────────
// The project being created. Kept until it is activated (S2-12), so going back a
// step keeps what was entered. Real API: POST /api/projects, then PATCH /api/projects/:id
// and PUT /api/projects/:id/scope/draft (S2-30, S2-27).
let setupDraft = null;

/** The project being created, or null when nothing has been saved yet. */
export const getProjectSetupDraft = async () =>
  USE_MOCKS ? respond(setupDraft && clone(setupDraft)) : api.getProjectSetupDraft();

/**
 * Save the new project as a Draft (Save draft / Configure scope on step 1, and the
 * selected deliverables on step 2). Merges `changes` into what was saved before.
 */
export const saveProjectSetupDraft = async (changes) => {
  if (!USE_MOCKS) return api.saveProjectSetupDraft(changes);
  setupDraft = { id: "new-project", deliverableIds: [], ...setupDraft, ...changes, status: "Draft" };
  return respond(clone(setupDraft));
};

/**
 * Activate the project being created (Review & activate, S2-12): creates scope v1.0
 * as the Active scope, makes the project Active and clears the setup draft.
 * Rejects when nothing is selected or a required prerequisite is missing.
 * Real API: POST /api/projects/:id/scope/draft/submit, then
 * POST /api/projects/:id/scope/versions/:versionId/authorize (S2-33).
 * @returns {Promise<object>} the activated project
 */
export const activateProjectSetup = async () => {
  if (!USE_MOCKS) return api.activateProjectSetup();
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

/**
 * People who can be the project lead – Project lead picker: [{ id, name }]. API: active
 * users (there is no global LEAD role; the chosen user becomes the project's LEAD member).
 */
export const getProjectLeads = async () => (USE_MOCKS ? respond(clone(projectLeadsMock)) : api.getProjectLeads());

/**
 * Methodology versions, e.g. { status: "Published" } for the Create project picker.
 * [{ id: "v1.0", label: "v1.0", status: "Published" }] – id is the version label.
 */
export const getMethodologyVersions = async ({ status } = {}) =>
  USE_MOCKS
    ? respond(clone(METHODOLOGY_VERSIONS.filter((v) => !status || v.status === status)))
    : api.getMethodologyVersions({ status });

/**
 * Deliverables of a methodology version grouped by workspace, with their actions
 * and prerequisites (concept 2 cards).
 * @param {{ methodologyVersion?: string }} [options] – version label, e.g. "v1.0"
 *        (default DEFAULT_METHODOLOGY_VERSION)
 */
export const getMethodologyDeliverables = async ({ methodologyVersion } = {}) =>
  USE_MOCKS ? respond(clone(getDeliverablesByCapability())) : api.getMethodologyDeliverables({ methodologyVersion });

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
  USE_MOCKS ? respond({ active: withCounts(activeVersion()), draft: withCounts(draftVersion()) }) : api.getProjectScope();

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
  if (!USE_MOCKS) return api.saveScopeDraft(deliverableIds);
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
 * are not selected. Ones the project already has a certified item for count as
 * satisfied (mock: ones already complete). The selection is checked as it is on screen –
 * nothing is saved.
 * @param {string[]} deliverableIds
 * @param {{ isNewProject?: boolean }} [options] – true = the project being created
 *        (setup wizard), otherwise the current project
 * @returns {Promise<{ missing: object[], satisfied: object[], blocking: boolean }>}
 *   missing / satisfied: [{ deliverableId, prerequisiteId, required }]
 */
export const checkScopeDependencies = async (deliverableIds, { isNewProject = false } = {}) => {
  if (!USE_MOCKS) return api.checkScopeDependencies(deliverableIds, { isNewProject });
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
