// Prompt Management service (S2-56).
// The only way the Prompt Management screens get or change prompt data. Returns
// mock data for now (mocks/prompts.js); next sprint (PM-INT) swaps each body for
// the Prompt Management APIs. Function names, arguments and returned shapes stay the same.
//
// Every function is async (returns a Promise), exactly like the real API will be.
// Rules from the Functional Design Principles (the API keeps them too):
//   - Published and Retired versions are never changed.
//   - A new draft always starts from a retained parent and never overwrites it.
//   - Publishing a new version never changes existing project assignments.
//   - A project-restricted version can only be assigned to its own projects.
//   - No eligible pinned prompt → execution is blocked (no silent substitution).
//   - A rerun creates a new run; an accepted artifact is never replaced automatically.

import {
  evidenceBaselinesMock,
  promptAssignmentBaselineMock,
  promptAssignmentsMock,
  promptFamiliesMock,
  promptMappingsMock,
  promptRunsMock,
  promptTemplatesMock,
  promptVersionsMock,
} from "../mocks/prompts";
import {
  ASSIGNMENT_STATUS,
  PROMPT_APPLICABILITY,
  PROMPT_LIFECYCLE,
  PROMPT_TIERS,
  RETIRE_BLOCK_ACTION,
  RUN_DISPOSITION,
  RUN_KIND,
  RUN_MODEL,
  RUN_PRECHECKS,
  RUN_STATUS,
  isApplicableToProject,
  isEditableVersion,
} from "../config/prompts";
import { getWorkspaceConfig } from "../config/workspaces";
import { getDeliverable } from "../config/methodology";
import { buildEffectiveInstructions, formatEvidenceReference } from "../utils/promptInstructions";

// Small delay so loading states are visible and behave like a real request.
const MOCK_DELAY_MS = 300;

const respond = (value) =>
  new Promise((resolve) => setTimeout(() => resolve(value), MOCK_DELAY_MS));

const fail = (message) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error(message)), MOCK_DELAY_MS));

const clone = (value) => JSON.parse(JSON.stringify(value));

// In-memory copies so changes made during a session stick until the page is reloaded.
const families = clone(promptFamiliesMock);
const versions = clone(promptVersionsMock);
const assignments = clone(promptAssignmentsMock);
const runs = clone(promptRunsMock);
const baseline = clone(promptAssignmentBaselineMock);

// "v1.0" → "v1.1": the next assignment baseline after an authorized change.
const nextBaselineVersion = (label) => {
  const [major = 1, minor = 0] = String(label).replace(/^v/, "").split(".").map(Number);
  return `v${major}.${minor + 1}`;
};

// How a baseline came about (DB: project_prompt_baselines.change_type).
const BASELINE_CHANGE_TYPE = { CHANGE: "CHANGE", REVERT: "REVERT" };

const findFamily = (id) => families.find((f) => f.id === id) || null;
const findVersion = (id) => versions.find((v) => v.id === id) || null;
const familyVersions = (familyId) => versions.filter((v) => v.familyId === familyId);
const findAssignment = (projectId, actionId) =>
  assignments.find((a) => a.projectId === projectId && a.actionId === actionId) || null;

// "v0.3" → 0.3 for ordering versions.
const versionNumber = (v) => parseFloat(String(v.version).replace(/^v/, "")) || 0;
const newestFirst = (list) => [...list].sort((a, b) => versionNumber(b) - versionNumber(a));

const today = () => new Date().toISOString().slice(0, 10);

// "Generate System Overview" – from the workspace config, or the mapping when the
// action is not in a workspace yet (e.g. Revise System Overview).
const actionLabel = (actionId) => {
  const mapping = promptMappingsMock.find((m) => m.actionId === actionId);
  const capability = getDeliverable(mapping?.deliverableId)?.capability;
  const action = (getWorkspaceConfig(capability)?.actions || []).find((a) => a.id === actionId);
  return action?.label || mapping?.actionLabel || actionId;
};

/** "generate-system-overview" → "Generate System Overview" (e.g. the filtered execution history). */
export const getPromptActionLabel = (actionId) => actionLabel(actionId);

const versionLabel = (id) => findVersion(id)?.version || null;

// ── Prompt Library (Screen 1) ──────────────────────────────────────────

/** A library row: Prompt ID, family, type, Latest, Default, State. */
const toFamilyRow = (family) => {
  const latest = newestFirst(familyVersions(family.id))[0] || null;
  return {
    ...clone(family),
    workspace: getWorkspaceConfig(family.capability)?.title || null, // null = common prompt
    tierLabel: PROMPT_TIERS.find((t) => t.id === family.tier)?.label || null,
    versionCount: familyVersions(family.id).length,
    latestVersion: latest?.version || null,
    defaultVersion: versionLabel(family.defaultVersionId), // null → "None"
    state: latest?.status || null,
    applicability: latest?.applicability || null, // of the latest version (S2-60)
  };
};

/**
 * What the signed-in user may do in the Prompt Library (S2-60). Only authorized
 * prompt authors see "+ New prompt family". Mock: always an author; the API
 * decides from the user's role next sprint (PM-INT).
 * @returns {Promise<{ canCreateFamily: boolean }>}
 */
export const getPromptPermissions = async () => respond({ canCreateFamily: true });

/**
 * Prompt families with optional search (name or ID) and filters.
 * @param {{ search?, capability?, type?, status?, owner?, tier? }} [filters] – status = State column
 */
export const getPromptFamilies = async ({ search = "", capability, type, status, owner, tier } = {}) => {
  const text = search.trim().toLowerCase();
  const rows = families
    .map(toFamilyRow)
    .filter((f) => !text || f.id.toLowerCase().includes(text) || f.name.toLowerCase().includes(text))
    .filter((f) => !capability || f.capability === capability)
    .filter((f) => !type || f.type === type)
    .filter((f) => !status || f.state === status)
    .filter((f) => !owner || f.owner === owner)
    .filter((f) => !tier || f.tier === Number(tier));
  return respond(rows);
};

// Stable prompt ID prefix per workspace: PRM-LD-001 (Legacy Discovery), PRM-COM-001 (common).
// LD and COM follow the conceptual screens; the others are proposed until the
// methodology owner confirms the naming.
const PROMPT_ID_CODES = {
  legacyDiscovery: "LD",
  businessRuleIntelligence: "BRI",
  modernizationAssessment: "MA",
  targetedModernization: "TM",
  aiCodeTransformation: "ACT",
};

const nextFamilyId = (capability) => {
  const prefix = `PRM-${PROMPT_ID_CODES[capability] || "COM"}-`;
  const used = families
    .filter((f) => f.id.startsWith(prefix))
    .map((f) => parseInt(f.id.slice(prefix.length), 10) || 0);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(3, "0")}`;
};

/**
 * Create a prompt family (Screen 1 "+ New prompt family", S2-60). Gets the next stable
 * ID for its workspace and an empty first Draft v0.1 (no parent) – the author pastes the
 * full text in the editor (Screen 2). Only authorized authors (getPromptPermissions).
 * @param {{ name, purpose, type, owner, capability, tier }} details – capability null = common
 * @returns {Promise<object>} the new library row (with id and the draft as latestVersion)
 */
export const createPromptFamily = async ({ name, purpose, type, owner, capability = null, tier = 1 }) => {
  const cleanName = (name || "").trim();
  if (!cleanName || !(purpose || "").trim() || !type || !(owner || "").trim()) {
    return fail("Name, purpose, type and owner are required.");
  }
  if (families.some((f) => f.name.toLowerCase() === cleanName.toLowerCase() && f.capability === capability)) {
    return fail(`A prompt family named "${cleanName}" already exists in this workspace.`);
  }

  const family = {
    id: nextFamilyId(capability),
    name: cleanName,
    title: `${cleanName} ${type} Prompt`,
    purpose: purpose.trim(),
    type,
    owner: owner.trim(),
    capability,
    tier: Number(tier),
    defaultVersionId: null, // nothing published yet → "None"
  };
  families.push(family);
  versions.push({
    id: `${family.id}-v0.1`,
    familyId: family.id,
    version: "v0.1",
    status: PROMPT_LIFECYCLE.DRAFT,
    parentVersionId: null,
    summary: "Initial draft",
    applicability: PROMPT_APPLICABILITY.STANDARD,
    projectIds: [],
    changeRationale: "",
    reviewNotes: "",
    author: family.owner,
    createdAt: today(),
    approver: null,
    effectiveDate: null,
    text: "",
  });
  return respond(toFamilyRow(family));
};

// ── Prompt Management & Editor (Screen 2) ──────────────────────────────

/**
 * One family with its versions (newest first) and mapped actions
 * ("Mapped action: Generate System Overview | Legacy Discovery / Tier-1").
 */
export const getPromptFamily = async (familyId) => {
  const family = findFamily(familyId);
  if (!family) return fail(`Unknown prompt family "${familyId}"`);
  const mappedActions = promptMappingsMock
    .filter((m) => m.familyId === familyId)
    .map((m) => ({ actionId: m.actionId, label: actionLabel(m.actionId), deliverableId: m.deliverableId }));
  return respond({
    ...toFamilyRow(family),
    mappedActions,
    versions: clone(newestFirst(familyVersions(familyId))),
  });
};

/** One version, e.g. to open it in the editor. */
export const getPromptVersion = async (versionId) => {
  const version = findVersion(versionId);
  return version ? respond(clone(version)) : fail(`Unknown prompt version "${versionId}"`);
};

/**
 * Save draft. Only a Draft can change; Published and Retired are immutable.
 * @param {string} versionId
 * @param {{ text?, changeRationale?, applicability?, projectIds? }} changes
 */
export const savePromptDraft = async (versionId, changes) => {
  const version = findVersion(versionId);
  if (!version) return fail(`Unknown prompt version "${versionId}"`);
  if (!isEditableVersion(version)) {
    return fail(`${version.version} is ${version.status}. Create a new version to edit.`);
  }
  ["text", "changeRationale", "applicability", "projectIds"].forEach((key) => {
    if (changes[key] !== undefined) version[key] = clone(changes[key]);
  });
  return respond(clone(version));
};

/** Record review – review / validation notes on a Draft before publication. */
export const recordPromptReview = async (versionId, reviewNotes) => {
  const version = findVersion(versionId);
  if (!version) return fail(`Unknown prompt version "${versionId}"`);
  if (!isEditableVersion(version)) return fail(`${version.version} is ${version.status} and cannot be changed.`);
  version.reviewNotes = reviewNotes;
  return respond(clone(version));
};

/**
 * Create new version from a retained (Published / Retired) parent. The parent is
 * copied, never overwritten.
 */
export const createDraftVersion = async (parentVersionId, { author }) => {
  const parent = findVersion(parentVersionId);
  if (!parent) return fail(`Unknown prompt version "${parentVersionId}"`);
  if (isEditableVersion(parent)) return fail("A new version starts from a Published or Retired version.");
  const list = familyVersions(parent.familyId);
  const next = `v${(Math.max(...list.map(versionNumber)) + 0.1).toFixed(1)}`;
  const draft = {
    id: `${parent.familyId}-${next}`,
    familyId: parent.familyId,
    version: next,
    status: PROMPT_LIFECYCLE.DRAFT,
    parentVersionId: parent.id,
    summary: "",
    applicability: parent.applicability,
    projectIds: [...(parent.projectIds || [])],
    changeRationale: "",
    reviewNotes: "",
    testSnapshot: null,
    author,
    createdAt: today(),
    approver: null,
    effectiveDate: null,
    text: parent.text,
  };
  versions.push(draft);
  return respond(clone(draft));
};

/**
 * Publish version. It becomes immutable and may be made the compatible default.
 * Existing project assignments are NOT changed.
 * @param {{ changeRationale, reviewNotes, approver, effectiveDate, makeDefault? }} details
 */
export const publishPromptVersion = async (
  versionId,
  { changeRationale, reviewNotes, approver, effectiveDate, makeDefault = false }
) => {
  const version = findVersion(versionId);
  if (!version) return fail(`Unknown prompt version "${versionId}"`);
  if (!isEditableVersion(version)) return fail(`Only a Draft can be published (${version.version} is ${version.status}).`);
  if (!version.text.trim()) return fail("Add the prompt text before publishing.");
  if (!changeRationale || !reviewNotes || !approver || !effectiveDate) {
    return fail("Change rationale, review notes, approver and effective date are required to publish.");
  }
  Object.assign(version, { status: PROMPT_LIFECYCLE.PUBLISHED, changeRationale, reviewNotes, approver, effectiveDate });
  if (makeDefault) findFamily(version.familyId).defaultVersionId = version.id;
  return respond(clone(version));
};

/** Designate a Published version as the family's compatible default. */
export const setDefaultPromptVersion = async (familyId, versionId) => {
  const family = findFamily(familyId);
  const version = findVersion(versionId);
  if (!family || version?.familyId !== familyId) return fail("Unknown prompt or version.");
  if (version.status !== PROMPT_LIFECYCLE.PUBLISHED) return fail("Only a Published version can be the default.");
  family.defaultVersionId = versionId;
  return respond(toFamilyRow(family));
};

/**
 * Active project assignments pinned to a version – the Retire dialog lists them,
 * each with the other versions it can move to.
 */
export const getAffectedAssignments = async (versionId) =>
  respond(
    assignments
      .filter((a) => a.versionId === versionId)
      .map((a) => ({
        ...toAssignmentRow(a),
        eligibleVersions: clone(eligibleVersions(a.familyId, a.projectId).filter((v) => v.id !== versionId)),
      }))
  );

/**
 * Retire a Published version. Every assignment pinned to it must be resolved: moved
 * to another eligible version, or left without a prompt (execution blocked). Each
 * change is added to the assignment's history. Nothing changes if one is unresolved.
 * @param {{ reason, authorizedBy?, effectiveDate?, resolutions?: { projectId, actionId, choice }[] }} details
 *        choice = version id or RETIRE_BLOCK_ACTION
 */
export const retirePromptVersion = async (
  versionId,
  { reason, authorizedBy, effectiveDate, resolutions = [] }
) => {
  const version = findVersion(versionId);
  if (!version) return fail(`Unknown prompt version "${versionId}"`);
  if (version.status !== PROMPT_LIFECYCLE.PUBLISHED) return fail("Only a Published version can be retired.");
  if (!reason) return fail("A reason is required to retire a version.");
  const affected = assignments
    .filter((a) => a.versionId === versionId)
    .map((a) => ({
      assignment: a,
      choice: resolutions.find((r) => r.projectId === a.projectId && r.actionId === a.actionId)?.choice,
    }));
  const isResolved = ({ assignment: a, choice }) =>
    choice === RETIRE_BLOCK_ACTION ||
    eligibleVersions(a.familyId, a.projectId).some((v) => v.id === choice && v.id !== versionId);
  if (!affected.every(isResolved)) return fail("Resolve every affected assignment first.");
  if (affected.length && (!authorizedBy || !effectiveDate)) {
    return fail("Authorization and effective date are required to change assignments.");
  }
  affected.forEach(({ assignment, choice }) => {
    const toVersionId = choice === RETIRE_BLOCK_ACTION ? null : choice;
    assignment.history.push({ fromVersionId: versionId, toVersionId, reason, authorizedBy, effectiveDate });
    assignment.versionId = toVersionId;
  });
  Object.assign(version, { status: PROMPT_LIFECYCLE.RETIRED, retiredReason: reason });
  const family = findFamily(version.familyId);
  if (family.defaultVersionId === versionId) family.defaultVersionId = null;
  return respond(clone(version));
};

// ── Mappings ───────────────────────────────────────────────────────────

/**
 * Deliverable → approved action → prompt family → compatible templates.
 * @param {{ deliverableId?, actionId?, familyId? }} [filters]
 */
export const getPromptMappings = async ({ deliverableId, actionId, familyId } = {}) => {
  const rows = promptMappingsMock
    .filter((m) => !deliverableId || m.deliverableId === deliverableId)
    .filter((m) => !actionId || m.actionId === actionId)
    .filter((m) => !familyId || m.familyId === familyId)
    .map((m) => ({
      deliverableId: m.deliverableId,
      deliverableName: getDeliverable(m.deliverableId)?.name || m.deliverableId,
      actionId: m.actionId,
      actionLabel: actionLabel(m.actionId),
      familyId: m.familyId,
      familyName: findFamily(m.familyId)?.name || null,
      templates: promptTemplatesMock.filter((t) => m.templateIds.includes(t.id)),
    }));
  return respond(clone(rows));
};

// ── Project Prompt Assignments (Screen 3) ──────────────────────────────

const assignmentStatus = (assignment) => {
  const version = findVersion(assignment.versionId);
  if (!version) return ASSIGNMENT_STATUS.MISSING;
  if (version.status === PROMPT_LIFECYCLE.RETIRED) return ASSIGNMENT_STATUS.RETIRED;
  return ASSIGNMENT_STATUS.PINNED;
};

// Published versions the project may use for a family, newest first.
const eligibleVersions = (familyId, projectId) =>
  newestFirst(familyVersions(familyId)).filter(
    (v) => v.status === PROMPT_LIFECYCLE.PUBLISHED && isApplicableToProject(v, projectId)
  );

/** A row: Deliverable, Approved action, Prompt ID, Assigned, Default at setup, Eligible update, status. */
const toAssignmentRow = (assignment) => {
  const assigned = findVersion(assignment.versionId);
  const newest = eligibleVersions(assignment.familyId, assignment.projectId)[0];
  const status = assignmentStatus(assignment);
  return {
    ...clone(assignment),
    deliverableName: getDeliverable(assignment.deliverableId)?.name || assignment.deliverableId,
    actionLabel: actionLabel(assignment.actionId),
    assignedVersion: assigned?.version || null,
    // The compatible default resolved at project setup – the first assignment (null → "None").
    defaultVersion: versionLabel(assignment.history.find((h) => h.fromVersionId === null)?.toVersionId),
    // A newer eligible version the project could move to (null → "None").
    eligibleUpdate: newest && (!assigned || versionNumber(newest) > versionNumber(assigned)) ? newest.version : null,
    status,
    executionBlocked: status !== ASSIGNMENT_STATUS.PINNED,
  };
};

/**
 * The project's assignment baseline: "Methodology v1.0 | Assignment baseline v1.0"
 * plus one row per in-scope approved action.
 */
export const getProjectPromptAssignments = async (projectId) =>
  respond({
    baseline: clone(baseline),
    rows: assignments.filter((a) => a.projectId === projectId).map(toAssignmentRow),
  });

/** Versions the project may pin for an action (other projects' restricted versions left out). */
export const getEligiblePromptVersions = async (projectId, actionId) => {
  const familyId = findAssignment(projectId, actionId)?.familyId;
  return respond(clone(familyId ? eligibleVersions(familyId, projectId) : []));
};

/**
 * Every Published version of the action's prompt family, newest first, for the
 * change-assignment dialog (S2-63). A version restricted to another project is
 * included but marked not assignable, so the dialog can show it disabled with the reason.
 * @returns {Promise<Array<{ id, version, applicability, isCurrent, isAssignable, blockedReason }>>}
 */
export const getAssignmentVersionOptions = async (projectId, actionId) => {
  const assignment = findAssignment(projectId, actionId);
  if (!assignment) return respond([]);
  const options = newestFirst(familyVersions(assignment.familyId))
    .filter((v) => v.status === PROMPT_LIFECYCLE.PUBLISHED)
    .map((v) => {
      const isAssignable = isApplicableToProject(v, projectId);
      return {
        id: v.id,
        version: v.version,
        summary: v.summary,
        applicability: v.applicability,
        isCurrent: v.id === assignment.versionId,
        isAssignable,
        blockedReason: isAssignable ? null : "Restricted to another project – cannot be assigned here.",
      };
    });
  return respond(options);
};

/**
 * Authorize assignment change. Records old / new version, reason, authorization
 * and effective date; a revert is also a new change.
 * @param {{ versionId, reason, authorizedBy, effectiveDate }} change
 */
export const changePromptAssignment = async (projectId, actionId, { versionId, reason, authorizedBy, effectiveDate }) => {
  const assignment = findAssignment(projectId, actionId);
  const version = findVersion(versionId);
  if (!assignment || !version || version.familyId !== assignment.familyId) {
    return fail("Unknown assignment or prompt version.");
  }
  if (version.status !== PROMPT_LIFECYCLE.PUBLISHED) return fail("Only a Published version can be assigned.");
  if (!isApplicableToProject(version, projectId)) {
    return fail(`${version.version} is restricted to another project and cannot be assigned here.`);
  }
  if (!reason || !authorizedBy || !effectiveDate) return fail("Reason, authorization and effective date are required.");
  // Every authorized change creates a new baseline; earlier ones are kept (DB:
  // project_prompt_baselines). Going back to a version the action had before is a REVERT.
  const isRevert = assignment.history.some((h) => h.toVersionId === version.id);
  baseline.version = nextBaselineVersion(baseline.version);
  assignment.history.push({
    fromVersionId: assignment.versionId,
    toVersionId: version.id,
    changeType: isRevert ? BASELINE_CHANGE_TYPE.REVERT : BASELINE_CHANGE_TYPE.CHANGE,
    baselineVersion: baseline.version,
    reason,
    authorizedBy,
    effectiveDate,
  });
  assignment.versionId = version.id;
  return respond(toAssignmentRow(assignment));
};

// ── Approved Action Execution & History (Screen 4) ─────────────────────

const toRunRow = (run) => ({
  ...clone(run),
  promptVersion: versionLabel(run.versionId),
  actionLabel: actionLabel(run.actionId),
});

/**
 * Execution history, newest first, optionally for one action or one workspace
 * (capability – the workspace of the run's deliverable, S2-65). Failed and test runs
 * are included; nothing is ever removed.
 */
export const getPromptRuns = async (projectId, { actionId, capability } = {}) =>
  respond(
    runs
      .filter(
        (r) =>
          r.projectId === projectId &&
          (!actionId || r.actionId === actionId) &&
          (!capability || getDeliverable(r.deliverableId)?.capability === capability)
      )
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map(toRunRow)
  );

/**
 * One run with the full minimum execution record (run detail, S2-65). Adds
 * evidenceSources: the run's evidence source ids as readable references
 * ("EV-001 Legacy source code package v1.1"). Secrets are never part of a run.
 */
export const getPromptRun = async (runId) => {
  const run = runs.find((r) => r.id === runId);
  if (!run) return fail(`Unknown run "${runId}"`);
  const evidenceBaseline = evidenceBaselinesMock.find(
    (b) => b.projectId === run.projectId && b.version === run.evidence?.version
  );
  const evidenceSources = (run.evidence?.sources || []).map((id) => {
    const source = evidenceBaseline?.sources.find((s) => s.id === id);
    return source ? formatEvidenceReference(source) : id;
  });
  return respond({ ...toRunRow(run), evidenceSources });
};

// ── Run pre-checks (Screen D, S2-64) ───────────────────────────────────
// Scope, eligible pinned prompt and required inputs are checked before every run
// (Functional Design Principles – minimum execution record). Each gives pass / fail
// with the reason; any fail blocks the run. Nothing is ever substituted: no other
// prompt version, and no evidence outside the authorized baseline.

const findMapping = (actionId) => promptMappingsMock.find((m) => m.actionId === actionId) || null;

const findEvidenceBaseline = (projectId) =>
  evidenceBaselinesMock.find((b) => b.projectId === projectId && b.authorized) || null;

const acceptedRun = (projectId, deliverableId) =>
  runs.find((r) => r.projectId === projectId && r.deliverableId === deliverableId && r.accepted) || null;

// "Project scope" – the workspace knows the scope (workspace API), so it is passed in.
const scopeCheck = (scope) => ({
  passed: Boolean(scope?.inScope),
  reason:
    scope?.reason ||
    (scope?.inScope
      ? "Used by a deliverable in the active project scope."
      : "Out of scope – no deliverable in the project scope uses this action."),
});

// "Eligible pinned prompt" – only the exact pinned Published version; never another one.
const promptCheck = (projectId, actionId) => {
  const mapping = findMapping(actionId);
  if (!mapping) {
    return { passed: false, reason: "No prompt family is mapped to this action yet, so it cannot run." };
  }
  const assignment = findAssignment(projectId, actionId);
  if (!assignment) {
    return {
      passed: false,
      reason: `No ${mapping.familyId} version is assigned to this action for this project. Assign a Published version in Project Settings › Prompt Assignments.`,
    };
  }
  const status = assignmentStatus(assignment);
  const version = findVersion(assignment.versionId);
  if (status === ASSIGNMENT_STATUS.MISSING) {
    return {
      passed: false,
      reason: `${assignment.familyId} has no eligible (Published) version pinned for this project. No other version is used instead.`,
    };
  }
  if (status === ASSIGNMENT_STATUS.RETIRED) {
    return {
      passed: false,
      reason: `The pinned version ${assignment.familyId} ${version.version} was retired. Pin another version in Prompt Assignments – no other version is used instead.`,
    };
  }
  return {
    passed: true,
    reason: `${assignment.familyId} ${version.version} (Published), pinned in assignment baseline ${baseline.version}.`,
  };
};

// Project parameters every prompt needs (DB: prompt_version_parameters with is_required,
// values in project_parameters). Evidence references come from the evidence baseline.
const REQUIRED_PARAMETERS = [
  { key: "clientName", label: "client name" },
  { key: "systemBoundaries", label: "system boundaries" },
];

// "Required inputs" – the project parameters, and each input the mapping needs, must
// exist for the project.
const inputsCheck = (projectId, actionId, parameters = {}) => {
  const mapping = findMapping(actionId);
  if (!mapping) return { passed: false, reason: "Cannot be checked – no prompt is mapped to this action." };
  const found = [];
  const missing = REQUIRED_PARAMETERS.filter(({ key }) => !String(parameters[key] || "").trim()).map(
    ({ label }) => `the ${label} project parameter`
  );
  (mapping.requiredInputs || []).forEach((input) => {
    if (input === "evidence-baseline") {
      const evidenceBaseline = findEvidenceBaseline(projectId);
      if (evidenceBaseline) {
        found.push(`Evidence baseline ${evidenceBaseline.version} (${evidenceBaseline.sources.length} approved sources)`);
      }
      else missing.push("an authorized evidence baseline");
    } else if (input.startsWith("accepted:")) {
      const deliverableId = input.slice("accepted:".length);
      const name = getDeliverable(deliverableId)?.name || deliverableId;
      const run = acceptedRun(projectId, deliverableId);
      if (run) found.push(`Accepted ${name} ${run.output.version}`);
      else missing.push(`an accepted ${name}`);
    }
  });
  if (missing.length) return { passed: false, reason: `Missing ${missing.join(" and ")}.` };
  return { passed: true, reason: found.length ? `${found.join("; ")}.` : "No inputs required." };
};

const runPrechecks = (projectId, actionId, scope, parameters) => {
  const results = {
    scope: scopeCheck(scope),
    prompt: promptCheck(projectId, actionId),
    inputs: inputsCheck(projectId, actionId, parameters),
  };
  return RUN_PRECHECKS.map(({ id, label }) => ({ id, label, ...results[id] }));
};

/**
 * Everything the run panel shows before an approved action runs (Screen D, S2-64):
 * the pre-checks, the pinned prompt, evidence baseline, template, model and the
 * previous run of the action (a new run is then a rerun).
 * @param {number} projectId
 * @param {string} actionId
 * @param {{ scope: { inScope: boolean, reason?: string }, parameters?: { clientName, systemBoundaries } }} options
 *   scope      : the workspace knows the scope
 *   parameters : the project parameters – required inputs (missing = the inputs check fails)
 * @returns {Promise<{ actionId, actionLabel, deliverableName, checks, canRun, prompt, instructions,
 *   assignmentBaseline, evidence, template, model, previousRun }>}
 *   checks: [{ id, label, passed, reason }] in RUN_PRECHECKS order; canRun = every check passed.
 *   prompt / instructions: the pinned version and its text – null / "" when not eligible.
 */
export const getActionRunPreparation = async (projectId, actionId, { scope, parameters } = {}) => {
  const checks = runPrechecks(projectId, actionId, scope, parameters);
  const mapping = findMapping(actionId);
  const assignment = findAssignment(projectId, actionId);
  const isPinned = Boolean(assignment) && assignmentStatus(assignment) === ASSIGNMENT_STATUS.PINNED;
  const version = isPinned ? findVersion(assignment.versionId) : null;
  const template = mapping && promptTemplatesMock.find((t) => mapping.templateIds.includes(t.id));
  const evidenceBaseline = findEvidenceBaseline(projectId);
  const previous = runs
    .filter((r) => r.projectId === projectId && r.actionId === actionId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return respond({
    actionId,
    actionLabel: actionLabel(actionId),
    deliverableName: mapping ? getDeliverable(mapping.deliverableId)?.name || mapping.deliverableId : null,
    checks,
    canRun: checks.every((c) => c.passed),
    prompt: version && { familyId: assignment.familyId, versionId: version.id, version: version.version },
    instructions: version?.text || "",
    assignmentBaseline: assignment ? baseline.version : null,
    evidence: evidenceBaseline && {
      version: evidenceBaseline.version,
      references: evidenceBaseline.sources.map(formatEvidenceReference),
    },
    template: template ? { id: template.id, version: template.version } : null,
    model: { ...RUN_MODEL },
    previousRun: previous ? toRunRow(previous) : null,
  });
};

/**
 * Execute / rerun an approved action with the project's pinned prompt (mock: no
 * AI call). Runs the same pre-checks as the run panel and blocks on any fail – never
 * substitutes another prompt. A rerun needs a reason, creates a NEW run and keeps
 * earlier ones; the accepted artifact is never replaced automatically.
 * @param {{ kind?, user, parentRunId?, reason?, scope?, parameters? }} options
 *   scope      : { inScope, reason } – as for getActionRunPreparation
 *   parameters : project parameters { clientName, systemBoundaries } – required inputs,
 *                added to the effective instructions with the evidence references (S2-64)
 */
export const runApprovedAction = async (
  projectId,
  actionId,
  { kind = RUN_KIND.PRODUCTION, user, parentRunId = null, reason = "", scope = { inScope: true }, parameters = {} }
) => {
  const checks = runPrechecks(projectId, actionId, scope, parameters);
  const failed = checks.find((c) => !c.passed);
  if (failed) return fail(`Execution blocked – ${failed.label}: ${failed.reason}`);
  if (parentRunId && !reason.trim()) return fail("A rerun needs a reason.");
  const assignment = findAssignment(projectId, actionId);
  const version = findVersion(assignment.versionId);
  const evidenceBaseline = findEvidenceBaseline(projectId);
  const references = evidenceBaseline ? evidenceBaseline.sources.map(formatEvidenceReference) : [];
  const previous = runs.filter((r) => r.projectId === projectId && r.actionId === actionId);
  const latestOutput = previous.map((r) => r.output).filter(Boolean).pop();
  const outputVersion = latestOutput ? `v${(versionNumber(latestOutput) + 0.1).toFixed(1)}` : "v0.1";
  const isTest = kind === RUN_KIND.TEST;
  const run = {
    ...clone(previous[previous.length - 1] || {}),
    id: `RUN-${String(runs.length + 1).padStart(3, "0")}`,
    projectId,
    deliverableId: assignment.deliverableId,
    actionId,
    familyId: assignment.familyId,
    versionId: version.id,
    assignmentBaseline: baseline.version, // the baseline in force now (S2-63)
    parameters: { ...parameters, evidenceReferences: references },
    effectiveInstructions: buildEffectiveInstructions(version.text, { ...parameters, evidenceReferences: references }),
    evidence: {
      version: evidenceBaseline?.version || null,
      sources: evidenceBaseline ? evidenceBaseline.sources.map((s) => s.id) : [],
    },
    model: RUN_MODEL.label,
    permissions: { tools: RUN_MODEL.toolsEnabled, web: RUN_MODEL.webAccess },
    prechecks: checks, // DB: action_runs.precheck_result
    kind,
    status: RUN_STATUS.SUCCEEDED,
    user,
    startedAt: new Date().toISOString(),
    output: { artifactName: getDeliverable(assignment.deliverableId)?.name || actionId, version: outputVersion },
    // A test run's output is kept for comparison only – it never goes to production.
    disposition: isTest ? RUN_DISPOSITION.TEST : RUN_DISPOSITION.IN_REVIEW,
    reason: reason.trim(),
    parentRunId,
    accepted: false, // never replaces the accepted artifact automatically
    // DB review_status: a test run starts NOT_REVIEWED, a production run goes to review.
    review: isTest ? "Not reviewed" : "In review",
  };
  runs.push(run);
  return respond(toRunRow(run));
};

/** Accept a run's output explicitly – the only accepted artifact for that action. */
export const acceptRunOutput = async (runId) => {
  const run = runs.find((r) => r.id === runId);
  if (!run) return fail(`Unknown run "${runId}"`);
  if (run.status !== RUN_STATUS.SUCCEEDED || run.kind !== RUN_KIND.PRODUCTION) {
    return fail("Only a successful production run can be accepted.");
  }
  runs
    .filter((r) => r.projectId === run.projectId && r.actionId === run.actionId)
    .forEach((r) => {
      r.accepted = r.id === runId;
      if (r.id === runId) r.disposition = RUN_DISPOSITION.ACCEPTED;
      else if (r.disposition === RUN_DISPOSITION.ACCEPTED) r.disposition = RUN_DISPOSITION.PREVIOUS;
    });
  return respond(toRunRow(run));
};
