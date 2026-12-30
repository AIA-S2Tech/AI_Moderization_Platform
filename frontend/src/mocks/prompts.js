// Mock Prompt Management data (S2-56).
// Read only through services/prompt.service.js – pages never import this file.
// Values follow S2Tech_Prompt_Management_Conceptual_Screens_v1.0.pdf.
// Illustrative only: IDs, defaults and lifecycle states are NOT publication approvals.
// The controlled Word prompts stay authoritative until migration is validated.
// Action ids come from config/workspaces.js, deliverable ids from config/methodology.js,
// the project from mocks/scope.js.

const PROJECT_ID = 1; // Eligibility Modernization (mocks/scope.js)

// Screen 2 shows this excerpt of the actual v0.3 prompt; the full text is pasted
// from the controlled Word prompt during migration.
const SYSTEM_OVERVIEW_TEXT = `ROLE, AUDIENCE AND OBJECTIVE
You are a senior S2Tech Medicaid/HHS modernization consultant preparing a Legacy Discovery System Overview for a state Medicaid program director, deputy director, CIO, modernization executive, and their business/IT leadership team. Analyze ONLY the approved evidence provided for this project. Produce an evidence-grounded, executive-useful overview that explains the system in plain business language first, then presents a sufficiently informative technical and operational picture. The document must be useful to a senior leader who has not read the codebase or other discovery artifacts.

The System Overview is the executive synthesis of the Legacy Discovery workstream: summarize the principal findings, including measurable technology footprint, but do not reproduce a full component inventory, rule catalog, interface inventory, process map, or evidence-gap register. The goal is a solid understanding of the system and its operational importance, not a page-count target.

NONNEGOTIABLE EVIDENCE AND ACCURACY RULES
Use only the provided evidence. Do not import outside agency facts, Medicaid regulations, organizational arrangements, operational assumptions, or technology versions.`;

// Drafts not yet migrated from the controlled Word prompts.
const NOT_MIGRATED_TEXT = "";

// ── Prompt families (Screen 1 – Prompt Library) ───────────────────────
// capability: workspace key, or null for a common prompt used across workspaces.
// defaultVersionId: the compatible default – a Published version, or null ("None").
export const promptFamiliesMock = [
  {
    id: "PRM-LD-001",
    name: "System Overview",
    title: "System Overview Generation Prompt",
    purpose: "Executive, evidence-grounded overview of the legacy system.",
    type: "Generation",
    owner: "S2Tech Methodology",
    capability: "legacyDiscovery",
    tier: 1,
    defaultVersionId: "PRM-LD-001-v0.2",
  },
  {
    id: "PRM-LD-002",
    name: "Application / Component Inventory",
    title: "Application / Component Inventory Generation Prompt",
    purpose: "Inventory of the applications and components found in the evidence.",
    type: "Generation",
    owner: "S2Tech Methodology",
    capability: "legacyDiscovery",
    tier: 1,
    defaultVersionId: null,
  },
  {
    id: "PRM-LD-003",
    name: "Evidence Gap Analysis",
    title: "Evidence Gap Analysis Generation Prompt",
    purpose: "Questions the evidence cannot answer yet, for SME follow-up.",
    type: "Generation",
    owner: "S2Tech Methodology",
    capability: "legacyDiscovery",
    tier: 1,
    defaultVersionId: null,
  },
  {
    id: "PRM-COM-001",
    name: "Controlled AI-Assisted Revision",
    title: "Controlled AI-Assisted Revision Prompt",
    purpose: "Revise a generated artifact from review findings without losing traceability.",
    type: "Revision",
    owner: "S2Tech Methodology",
    capability: null,
    tier: 1,
    defaultVersionId: null,
  },
];

// ── Prompt versions (Screen 2 – editor and version history) ────────────
// summary: one line under the version in Version history.
// testSnapshot: the exact snapshot frozen for tests (none for v0.3 – not retested).
// parentVersionId: the retained version this one was created from (lineage).
export const promptVersionsMock = [
  {
    id: "PRM-LD-001-v0.1",
    familyId: "PRM-LD-001",
    version: "v0.1",
    status: "Published",
    parentVersionId: null,
    summary: "Initial experiment baseline",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "Initial experiment baseline.",
    reviewNotes: "Experiment results reviewed.",
    testSnapshot: { id: "PRM-LD-001-v0.1-T1", frozenAt: "2026-09-08" },
    author: "S2Tech Methodology",
    createdAt: "2026-09-01",
    approver: "Methodology Owner",
    effectiveDate: "2026-09-15",
    text: SYSTEM_OVERVIEW_TEXT,
  },
  {
    id: "PRM-LD-001-v0.2",
    familyId: "PRM-LD-001",
    version: "v0.2",
    status: "Published",
    parentVersionId: "PRM-LD-001-v0.1",
    summary: "Cycle 2 tested baseline",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "Cycle 2 tested baseline.",
    reviewNotes: "Cycle 2 test results reviewed.",
    testSnapshot: { id: "PRM-LD-001-v0.2-T1", frozenAt: "2026-10-25" },
    author: "S2Tech Methodology",
    createdAt: "2026-10-20",
    approver: "Methodology Owner",
    effectiveDate: "2026-11-01",
    text: SYSTEM_OVERVIEW_TEXT,
  },
  {
    id: "PRM-LD-001-v0.3",
    familyId: "PRM-LD-001",
    version: "v0.3",
    status: "Draft",
    parentVersionId: "PRM-LD-001-v0.2",
    summary: "Cycle 2 editorial refinements",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "Separate issue register; simplify footprint; omit rule values.",
    reviewNotes: "Focused review pending.",
    author: "S2Tech Methodology",
    createdAt: "2026-11-20",
    approver: null,
    effectiveDate: null,
    text: SYSTEM_OVERVIEW_TEXT,
  },
  // Restricted to another project (id 2) – shows that it cannot be assigned to
  // Eligibility Modernization (S2-63: disabled with a tooltip).
  {
    id: "PRM-LD-001-v0.4",
    familyId: "PRM-LD-001",
    version: "v0.4",
    status: "Published",
    parentVersionId: "PRM-LD-001-v0.2",
    summary: "Client-specific variant for another project",
    applicability: "Project-restricted",
    projectIds: [2],
    changeRationale: "Client-specific terminology for another engagement.",
    reviewNotes: "Focused review completed.",
    testSnapshot: { id: "PRM-LD-001-v0.4-T1", frozenAt: "2026-11-25" },
    author: "S2Tech Methodology",
    createdAt: "2026-11-24",
    approver: "Methodology Owner",
    effectiveDate: "2026-12-01",
    text: SYSTEM_OVERVIEW_TEXT,
  },
  {
    id: "PRM-LD-002-v0.1",
    familyId: "PRM-LD-002",
    version: "v0.1",
    status: "Draft",
    parentVersionId: null,
    summary: "Initial draft",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "",
    reviewNotes: "",
    author: "S2Tech Methodology",
    createdAt: "2026-11-20",
    approver: null,
    effectiveDate: null,
    text: NOT_MIGRATED_TEXT,
  },
  {
    id: "PRM-LD-003-v0.1",
    familyId: "PRM-LD-003",
    version: "v0.1",
    status: "Draft",
    parentVersionId: null,
    summary: "Initial draft",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "",
    reviewNotes: "",
    author: "S2Tech Methodology",
    createdAt: "2026-11-20",
    approver: null,
    effectiveDate: null,
    text: NOT_MIGRATED_TEXT,
  },
  {
    id: "PRM-COM-001-v0.1",
    familyId: "PRM-COM-001",
    version: "v0.1",
    status: "Draft",
    parentVersionId: null,
    summary: "Initial draft",
    applicability: "Standard",
    projectIds: [],
    changeRationale: "",
    reviewNotes: "",
    author: "S2Tech Methodology",
    createdAt: "2026-11-20",
    approver: null,
    effectiveDate: null,
    text: NOT_MIGRATED_TEXT,
  },
];

// ── Compatible templates ───────────────────────────────────────────────
export const promptTemplatesMock = [
  { id: "TPL-LD-001", name: "System Overview", version: "v1.0" },
  { id: "TPL-LD-002", name: "Application / Component Inventory", version: "v1.0" },
  { id: "TPL-LD-003", name: "Evidence Gap Analysis", version: "v1.0" },
];

// ── Mappings: deliverable → approved action → prompt family → templates ─
// Several prompts per deliverable (System Overview has a generation and a
// revision prompt); one prompt can serve several deliverables.
// actionLabel only for actions not in config/workspaces.js yet.
// requiredInputs (S2-64): what must exist before the action may run – the "Required
// inputs" pre-check:
//   "evidence-baseline"       : an authorized evidence baseline for the project
//   "accepted:<deliverableId>": the accepted artifact of that deliverable (e.g. to revise it)
// Mock-only field: the DB has no column for it – the backend derives required inputs from
// prompt_version_parameters (is_required) and records the ones used in action_run_inputs.
export const promptMappingsMock = [
  {
    deliverableId: "system-overview",
    actionId: "generate-system-overview",
    familyId: "PRM-LD-001",
    templateIds: ["TPL-LD-001"],
    requiredInputs: ["evidence-baseline"],
  },
  {
    deliverableId: "application-component-inventory",
    actionId: "generate-application-inventory",
    familyId: "PRM-LD-002",
    templateIds: ["TPL-LD-002"],
    requiredInputs: ["evidence-baseline"],
  },
  {
    deliverableId: "evidence-gap-analysis",
    actionId: "identify-evidence-gaps",
    familyId: "PRM-LD-003",
    templateIds: ["TPL-LD-003"],
    requiredInputs: ["evidence-baseline"],
  },
  {
    deliverableId: "system-overview",
    actionId: "revise-system-overview",
    actionLabel: "Revise System Overview",
    familyId: "PRM-COM-001",
    templateIds: ["TPL-LD-001"],
    requiredInputs: ["evidence-baseline", "accepted:system-overview"],
  },
];

// ── Evidence baseline (S2-64 – run pre-checks and project parameters) ──
// The authorized set of evidence versions an action runs on ("Evidence: v1.1" on
// Screen 4). Only approved evidence is in it; the sources are the evidence references
// passed to the AI as project parameters. Illustrative records.
// DB: no baseline table – the sources are VALIDATED evidence_items of the project
// (version = evidence_items.version_label); a run records each one in action_run_inputs
// (input_type EVIDENCE).
export const evidenceBaselinesMock = [
  {
    projectId: PROJECT_ID,
    version: "v1.1",
    authorized: true,
    sources: [
      { id: "EV-001", name: "Legacy source code package", version: "1.1" },
      { id: "EV-002", name: "Background documentation", version: "1.1" },
      { id: "EV-003", name: "Database definitions", version: "1.1" },
    ],
  },
];

// ── Project assignment baseline (Screen 3) ─────────────────────────────
// "Methodology v1.0 | Assignment baseline v1.0". The baseline has its own
// version, separate from scope, prompt and template versions.
export const promptAssignmentBaselineMock = { projectId: PROJECT_ID, version: "v1.0", methodologyVersion: "v1.0" };

// The exact version pinned per in-scope approved action. versionId null = no
// eligible (Published) version yet, so execution of that action is blocked.
export const promptAssignmentsMock = [
  {
    projectId: PROJECT_ID,
    deliverableId: "system-overview",
    actionId: "generate-system-overview",
    familyId: "PRM-LD-001",
    versionId: "PRM-LD-001-v0.1",
    history: [
      { fromVersionId: null, toVersionId: "PRM-LD-001-v0.1", reason: "Default at project setup", authorizedBy: "Project Lead", effectiveDate: "2026-10-01" },
    ],
  },
  { projectId: PROJECT_ID, deliverableId: "application-component-inventory", actionId: "generate-application-inventory", familyId: "PRM-LD-002", versionId: null, history: [] },
  { projectId: PROJECT_ID, deliverableId: "evidence-gap-analysis", actionId: "identify-evidence-gaps", familyId: "PRM-LD-003", versionId: null, history: [] },
  { projectId: PROJECT_ID, deliverableId: "system-overview", actionId: "revise-system-overview", familyId: "PRM-COM-001", versionId: null, history: [] },
];

// ── Run records (Screen 4 – execution history) ─────────────────────────
// Minimum execution record. Secrets (API keys) are never stored.
const runRecord = (run) => ({
  projectId: PROJECT_ID,
  deliverableId: "system-overview",
  actionId: "generate-system-overview",
  familyId: "PRM-LD-001",
  kind: "Production",
  status: "Succeeded",
  model: "Configured project model",
  settings: { temperature: 0.2 },
  permissions: { tools: false, web: false },
  template: { id: "TPL-LD-001", version: "v1.0" },
  user: "Practitioner",
  durationSec: null, // recorded where available
  cost: null, // recorded where available
  ...run,
});

export const promptRunsMock = [
  runRecord({
    id: "RUN-001",
    versionId: "PRM-LD-001-v0.1",
    assignmentBaseline: "v1.0",
    effectiveInstructions: SYSTEM_OVERVIEW_TEXT,
    evidence: { version: "v1.0", sources: [] },
    inputArtifacts: [],
    startedAt: "2026-10-05T10:00:00Z",
    output: { artifactName: "System Overview", version: "v0.1" },
    disposition: "Previous output",
    reason: "initial generation",
    parentRunId: null,
    accepted: false,
    review: "Superseded by RUN-002",
  }),
  runRecord({
    id: "RUN-002",
    versionId: "PRM-LD-001-v0.1",
    assignmentBaseline: "v1.0",
    effectiveInstructions: SYSTEM_OVERVIEW_TEXT,
    evidence: { version: "v1.1", sources: [] },
    inputArtifacts: [{ name: "System Overview", version: "v0.1" }],
    startedAt: "2026-10-28T10:00:00Z",
    output: { artifactName: "System Overview", version: "v0.2" },
    disposition: "Accepted",
    reason: "additional evidence",
    parentRunId: "RUN-001",
    accepted: true,
    review: "Accepted",
  }),
];
