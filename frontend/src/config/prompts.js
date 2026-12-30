// Prompt Management config (S2-56).
// Fixed vocabulary of the four Prompt Management screens (Prompt Management
// Conceptual Screens v1.1): 1 Prompt Library, 2 Prompt Management & Editor,
// 3 Project Prompt Assignments, 4 Approved Action Execution & History.
// Live data – families, versions, mappings, assignments, runs – comes from
// services/prompt.service.js, never from here.
//
// Prompt family : stable prompt ID, name, purpose, type, owner and mappings.
// Prompt version: the executable text of a family at one point in time.
//                 Draft → Published → Retired. A Published version is immutable;
//                 a change is always a new Draft created from a retained parent.

// ── Version lifecycle ──────────────────────────────────────────────────
// Draft     : editable; the exact snapshot used for tests is frozen.
// Published : immutable; eligible for compatible project assignments.
// Retired   : no new use; affected assignments are resolved explicitly.
export const PROMPT_LIFECYCLE = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  RETIRED: "Retired",
};

// Only a Draft can be edited; Published and Retired open read-only.
export const isEditableVersion = (version) => version?.status === PROMPT_LIFECYCLE.DRAFT;

// ── Applicability ──────────────────────────────────────────────────────
export const PROMPT_APPLICABILITY = {
  STANDARD: "Standard",
  PROJECT_RESTRICTED: "Project-restricted",
};

// Text shown on the editor ("Applicability: Standard methodology").
export const APPLICABILITY_LABELS = {
  [PROMPT_APPLICABILITY.STANDARD]: "Standard methodology",
  [PROMPT_APPLICABILITY.PROJECT_RESTRICTED]: "Project-restricted",
};

/** Can this version be used by the given project? */
export const isApplicableToProject = (version, projectId) =>
  version?.applicability !== PROMPT_APPLICABILITY.PROJECT_RESTRICTED ||
  (version.projectIds || []).includes(projectId);

// ── Prompt types (Library "Type" filter) ───────────────────────────────
export const PROMPT_TYPES = ["Generation", "Revision"];

// ── Catalog tiers ──────────────────────────────────────────────────────
// Tier-1 is implemented first; the catalog can expand to all three tiers by
// setting active to true.
export const PROMPT_TIERS = [
  { id: 1, label: "Tier-1", active: true },
  { id: 2, label: "Tier-2", active: false },
  { id: 3, label: "Tier-3", active: false },
];

// ── Project prompt assignment (Screen 3) ───────────────────────────────
export const ASSIGNMENT_STATUS = {
  PINNED: "Pinned",
  MISSING: "Missing eligible prompt", // execution blocked
  RETIRED: "Retired – action needed", // pinned version was retired
};

// Retire dialog choice: leave the action without a prompt until it is reassigned.
export const RETIRE_BLOCK_ACTION = "block";

// ── Publishing ─────────────────────────────────────────────────────────
// Publish is visible only to central methodology owners. Role names come from the
// signed-in user; "methodology_owner" is to be confirmed with the backend.
export const PROMPT_PUBLISHER_ROLES = ["methodology_owner"];

export const canPublishPrompts = (user) =>
  (user?.roles || []).some((role) => PROMPT_PUBLISHER_ROLES.includes(role));

// Who may change a project's prompt assignments (S2-63). Functional Design Principles:
// "project leads manage authorized assignments". Project role names as in project_members.
export const ASSIGNMENT_MANAGER_ROLES = ["LEAD"];

export const canManageAssignments = (user) =>
  (user?.roles || []).some((role) => ASSIGNMENT_MANAGER_ROLES.includes(role));

// ── Run records (Screen 4) ─────────────────────────────────────────────
export const RUN_KIND = {
  TEST: "Test", // a test run does not authorize production use
  PRODUCTION: "Production",
};

export const RUN_STATUS = {
  SUCCEEDED: "Succeeded",
  FAILED: "Failed",
};

// "Disposition" column of the execution history.
export const RUN_DISPOSITION = {
  ACCEPTED: "Accepted",
  IN_REVIEW: "In review",
  PREVIOUS: "Previous output",
  TEST: "Test only", // a test run's output is never used in production (S2-64)
};

// Shown with every test run (Functional Design Principles – client-driven improvements).
export const TEST_RUN_NOTICE = "A test run does not authorize production use.";

// ── Run pre-checks (Screen D, S2-64) ───────────────────────────────────
// Checked before an approved action runs, in this order. Every one must pass – any
// fail blocks Run, and no other prompt or input is ever substituted.
export const RUN_PRECHECKS = [
  { id: "scope", label: "Project scope" },
  { id: "prompt", label: "Eligible pinned prompt" },
  { id: "inputs", label: "Required inputs" },
];

// Model and permissions an approved action runs with (as exposed to users). Mock until
// the provider / model settings exist; secrets (API keys) are never shown or stored.
export const RUN_MODEL = { label: "Configured project model", webAccess: false, toolsEnabled: false };
