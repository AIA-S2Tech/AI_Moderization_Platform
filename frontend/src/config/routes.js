import { generatePath, matchPath } from "react-router-dom";

export const ROUTES = {
  // Public
  SIGN_IN: "/sign-in",
  SIGN_UP: "/sign-up",
  FORGOT_PASSWORD: "/forgot-password",
  CONTACT_US: "/contact-us",
  ABOUT: "/about",

  // Home
  ROOT: "/",
  DASHBOARD: "/dashboard",

  // Methodology workspaces (5)
  LEGACY_DISCOVERY: "/workspaces/legacy-discovery",
  BUSINESS_RULE_INTELLIGENCE: "/workspaces/business-rule-intelligence",
  MODERNIZATION_ASSESSMENT: "/workspaces/modernization-assessment",
  TARGETED_MODERNIZATION: "/workspaces/targeted-modernization",
  AI_CODE_TRANSFORMATION: "/workspaces/ai-code-transformation",

  // Prompt Management – Screen B, one prompt family (S2-61)
  PROMPT_FAMILY: "/methodology/prompts/:familyId",

  // Repositories (hub + 3)
  REPOSITORIES: "/repositories",
  EVIDENCE_REPOSITORY: "/repositories/evidence",
  // Evidence Details & Package Contents (S3-08); :evidenceId is the display ID, e.g. EV-001.
  EVIDENCE_DETAILS: "/projects/:id/evidence/:evidenceId",
  ARTIFACT_DETAILS: "/projects/:id/artifacts/:artifactId", // S3-41
  ARTIFACT_ASSIGN_REVIEW: "/projects/:id/artifacts/:artifactId/assign-review", // S3-45
  // Evidence Intake Review (S3-14): one item, or several from "Review selected items"
  // (bulk: ?ids=EV-001,EV-004). Evidence Baselines (S3-15).
  EVIDENCE_INTAKE_REVIEW: "/projects/:id/evidence/:evidenceId/intake-review",
  EVIDENCE_BULK_REVIEW: "/projects/:id/evidence-intake-review",
  EVIDENCE_BASELINES: "/projects/:id/evidence-baselines",
  ARTIFACT_REPOSITORY: "/repositories/artifacts",
  CERTIFIED_REPOSITORY: "/repositories/certified",
  // Certified Document Viewer (S3-67): one certified item, by its id, e.g. /projects/1/certified/4
  CERTIFIED_DOCUMENT: "/projects/:id/certified/:itemId",
  // The signed-in reviewer's artifact review assignments (S3-46), from the user menu and Home.
  MY_REVIEW_ASSIGNMENTS: "/my-review-assignments",
  // Perform & Record Review (S3-50): one assigned version, e.g. /my-review-assignments/AR-002/1.1
  MY_REVIEW: "/my-review-assignments/:artifactId/:version",

  // Top-nav sections not in Sprint 1 scope (placeholder pages only)
  PROJECTS: "/projects",
  // Create project wizard (S2-07): 1 Project details › 2 Configure scope › 3 Review & activate
  PROJECT_NEW: "/projects/new",
  PROJECT_NEW_SCOPE: "/projects/new/scope",
  PROJECT_NEW_REVIEW: "/projects/new/review", // S2-12
  REPORTS: "/reports",
  ADMIN_USERS: "/admin/users",
  ADMIN_SETTINGS: "/admin/settings",
  // Project Settings › Scope – change mode of the scope screen (S2-09)
  PROJECT_SCOPE: "/admin/settings/scope",
  PROJECT_SCOPE_HISTORY: "/admin/settings/scope-history", // S2-24
  PROJECT_PROMPT_ASSIGNMENTS: "/admin/settings/prompt-assignments", // S2-63 – Prompt Management Screen C
  PROFILE: "/profile",

  // TopNav actions (T-40)
  SEARCH: "/search",
  HELP: "/help",

  // Prompt Management (Methodology): Screen A Prompt Library (S2-60).
  // Screen B opens at /methodology/prompts/:familyId (S2-61).
  PROMPT_LIBRARY: "/methodology/prompts",

  // Internal – shared component showcase (page built in T-07)
  DEV_UI_KIT: "/dev/ui-kit",
};

// The 5 methodology workspaces, in methodology order.
// Used by the TopNav dropdown, Dashboard workspace list and Breadcrumb.
export const WORKSPACE_ROUTES = [
  { key: "legacyDiscovery", step: 1, label: "Legacy Discovery", path: ROUTES.LEGACY_DISCOVERY },
  { key: "businessRuleIntelligence", step: 2, label: "Business Rule Intelligence", path: ROUTES.BUSINESS_RULE_INTELLIGENCE },
  { key: "modernizationAssessment", step: 3, label: "Modernization Assessment", path: ROUTES.MODERNIZATION_ASSESSMENT },
  { key: "targetedModernization", step: 4, label: "Targeted Modernization", path: ROUTES.TARGETED_MODERNIZATION },
  { key: "aiCodeTransformation", step: 5, label: "AI-Assisted Code Transformation", path: ROUTES.AI_CODE_TRANSFORMATION },
];

// `breadcrumb` is the short name the repository designs use in the trail (S3-60),
// e.g. Artifact Repository / AR-002 v1.1 / Assign review.
export const REPOSITORY_ROUTES = [
  { key: "evidence", label: "Evidence Repository", breadcrumb: "Evidence Repository", path: ROUTES.EVIDENCE_REPOSITORY },
  {
    key: "artifacts",
    label: "Working / Generated Artifact Repository",
    breadcrumb: "Artifact Repository",
    path: ROUTES.ARTIFACT_REPOSITORY,
  },
  {
    key: "certified",
    label: "Certified Knowledge Repository",
    breadcrumb: "Certified Knowledge Repository",
    path: ROUTES.CERTIFIED_REPOSITORY,
  },
];

export const ADMIN_ROUTES = [
  { key: "users", label: "Users & Roles", path: ROUTES.ADMIN_USERS },
  { key: "settings", label: "Project Settings", path: ROUTES.ADMIN_SETTINGS },
];

// Every authenticated page. `parent` is the path of the parent page, so the
// Breadcrumb (T-42) can walk up the tree: Home › Repositories › Evidence Repository.
// `component` is the key AppRoutes uses to pick the page element.
export const PRIVATE_PAGES = [
  { path: ROUTES.DASHBOARD, title: "Project Workspace (Home)", breadcrumb: "Home", parent: null },

  ...WORKSPACE_ROUTES.map((w) => ({
    path: w.path,
    title: `${w.label} Workspace`,
    breadcrumb: w.label,
    parent: ROUTES.DASHBOARD,
  })),

  // Breadcrumb shows the prompt ID from the URL, under Prompt Management (the Prompt
  // Library): Home › Prompt Management › PRM-LD-001 (S2-19, design: Methodology / Prompt
  // Management / PRM-LD-001).
  { path: ROUTES.PROMPT_FAMILY, title: "Prompt Management", breadcrumb: ":familyId", parent: ROUTES.PROMPT_LIBRARY },

  { path: ROUTES.REPOSITORIES, title: "Project Repositories", breadcrumb: "Repositories", parent: ROUTES.DASHBOARD },
  ...REPOSITORY_ROUTES.map((r) => ({
    path: r.path,
    title: r.label,
    breadcrumb: r.breadcrumb,
    parent: ROUTES.REPOSITORIES,
  })),

  // Home › Repositories › Evidence Repository › EV-001 (design: Evidence Repository / EV-001).
  { path: ROUTES.EVIDENCE_DETAILS, title: "Evidence Details", breadcrumb: ":evidenceId", parent: ROUTES.EVIDENCE_REPOSITORY },
  { path: ROUTES.ARTIFACT_DETAILS, title: "Artifact Details", breadcrumb: ":artifactId", parent: ROUTES.ARTIFACT_REPOSITORY },
  // Home › … › Certified Knowledge Repository › Document Viewer (Certified p3 navigation).
  { path: ROUTES.CERTIFIED_DOCUMENT, title: "Certified Document Viewer", breadcrumb: "Document Viewer", parent: ROUTES.CERTIFIED_REPOSITORY },
  // … › AR-002 › Assign review (design: Artifact Repository / AR-002 v1.1 / Assign review).
  { path: ROUTES.ARTIFACT_ASSIGN_REVIEW, title: "Assign Professional Review", breadcrumb: "Assign review", parent: ROUTES.ARTIFACT_DETAILS },
  { path: ROUTES.MY_REVIEW_ASSIGNMENTS, title: "My Review Assignments", breadcrumb: "My review assignments", parent: ROUTES.DASHBOARD },
  // My review assignments › AR-002 (design: My review assignments / AR-002 v1.1).
  { path: ROUTES.MY_REVIEW, title: "Perform & Record Review", breadcrumb: ":artifactId", parent: ROUTES.MY_REVIEW_ASSIGNMENTS },
  // … › EV-001 › Intake review (design: Evidence Repository / EV-001 / Intake review).
  { path: ROUTES.EVIDENCE_INTAKE_REVIEW, title: "Evidence Intake Review", breadcrumb: "Intake review", parent: ROUTES.EVIDENCE_DETAILS },
  { path: ROUTES.EVIDENCE_BULK_REVIEW, title: "Evidence Intake Review", breadcrumb: "Intake review", parent: ROUTES.EVIDENCE_REPOSITORY },
  // … › Evidence Repository › Evidence baselines (design: Evidence Repository / Evidence baselines).
  { path: ROUTES.EVIDENCE_BASELINES, title: "Evidence Baselines", breadcrumb: "Evidence baselines", parent: ROUTES.EVIDENCE_REPOSITORY },

  { path: ROUTES.PROJECTS, title: "Projects", breadcrumb: "Projects", parent: ROUTES.DASHBOARD },
  { path: ROUTES.PROJECT_NEW, title: "Create project", breadcrumb: "Create project", parent: ROUTES.PROJECTS },
  { path: ROUTES.PROJECT_NEW_SCOPE, title: "Configure scope", breadcrumb: "Configure scope", parent: ROUTES.PROJECT_NEW },
  { path: ROUTES.PROJECT_NEW_REVIEW, title: "Review & activate", breadcrumb: "Review & activate", parent: ROUTES.PROJECT_NEW_SCOPE },
  { path: ROUTES.REPORTS, title: "Reports", breadcrumb: "Reports", parent: ROUTES.DASHBOARD },
  ...ADMIN_ROUTES.map((a) => ({
    path: a.path,
    title: a.label,
    breadcrumb: a.label,
    parent: ROUTES.DASHBOARD,
  })),
  { path: ROUTES.PROJECT_SCOPE, title: "Project Scope & Configuration", breadcrumb: "Scope", parent: ROUTES.ADMIN_SETTINGS },
  { path: ROUTES.PROJECT_SCOPE_HISTORY, title: "Project Scope Change & History", breadcrumb: "Scope History", parent: ROUTES.ADMIN_SETTINGS },
  { path: ROUTES.PROJECT_PROMPT_ASSIGNMENTS, title: "Project Prompt Assignments", breadcrumb: "Prompt Assignments", parent: ROUTES.ADMIN_SETTINGS },
  { path: ROUTES.PROFILE, title: "My Profile", breadcrumb: "Profile", parent: ROUTES.DASHBOARD },
  { path: ROUTES.SEARCH, title: "Search Results", breadcrumb: "Search", parent: ROUTES.DASHBOARD },
  { path: ROUTES.HELP, title: "Help & Support", breadcrumb: "Help", parent: ROUTES.DASHBOARD },
  { path: ROUTES.PROMPT_LIBRARY, title: "Prompt Library", breadcrumb: "Prompt Management", parent: ROUTES.DASHBOARD },
  { path: ROUTES.DEV_UI_KIT, title: "UI Kit (internal)", breadcrumb: "UI Kit", parent: ROUTES.DASHBOARD },
];

/** artifactDetailsPath(1, "AR-002") → "/projects/1/artifacts/AR-002" */
export const artifactDetailsPath = (projectId, artifactId) =>
  generatePath(ROUTES.ARTIFACT_DETAILS, { id: String(projectId), artifactId: String(artifactId) });

/** artifactAssignReviewPath(1, "AR-002") → "/projects/1/artifacts/AR-002/assign-review" */
export const artifactAssignReviewPath = (projectId, artifactId) =>
  generatePath(ROUTES.ARTIFACT_ASSIGN_REVIEW, { id: String(projectId), artifactId: String(artifactId) });

/** certifiedDocumentPath(1, 4) → "/projects/1/certified/4" */
export const certifiedDocumentPath = (projectId, itemId) =>
  generatePath(ROUTES.CERTIFIED_DOCUMENT, { id: String(projectId), itemId: String(itemId) });

/** myReviewPath("AR-002", "1.1") → "/my-review-assignments/AR-002/1.1" */
export const myReviewPath = (artifactId, version) =>
  generatePath(ROUTES.MY_REVIEW, { artifactId: String(artifactId), version: String(version) });

/** evidenceDetailsPath(1, "EV-001") → "/projects/1/evidence/EV-001" */
export const evidenceDetailsPath = (projectId, evidenceId) =>
  generatePath(ROUTES.EVIDENCE_DETAILS, { id: String(projectId), evidenceId: String(evidenceId) });

/**
 * Intake review of one item, or of several (bulk):
 * evidenceReviewPath(1, ["EV-004"])           → "/projects/1/evidence/EV-004/intake-review"
 * evidenceReviewPath(1, ["EV-004", "EV-005"]) → "/projects/1/evidence-intake-review?ids=EV-004,EV-005"
 */
export const evidenceReviewPath = (projectId, evidenceIds) =>
  evidenceIds.length === 1
    ? generatePath(ROUTES.EVIDENCE_INTAKE_REVIEW, { id: String(projectId), evidenceId: String(evidenceIds[0]) })
    : `${generatePath(ROUTES.EVIDENCE_BULK_REVIEW, { id: String(projectId) })}?ids=${evidenceIds.join(",")}`;

/** evidenceBaselinesPath(1) → "/projects/1/evidence-baselines" */
export const evidenceBaselinesPath = (projectId) =>
  generatePath(ROUTES.EVIDENCE_BASELINES, { id: String(projectId) });

/**
 * Execution history of one approved action in its workspace (Prompt Management Screen D),
 * opened from a Project Prompt Assignments row:
 * actionHistoryPath("legacyDiscovery", "generate-system-overview")
 *   → "/workspaces/legacy-discovery?tab=actions&action=generate-system-overview"
 * Returns null for an unknown workspace.
 */
export const actionHistoryPath = (workspaceKey, actionId) => {
  const workspace = WORKSPACE_ROUTES.find((w) => w.key === workspaceKey);
  if (!workspace) return null;
  return `${workspace.path}?${new URLSearchParams({ tab: "actions", action: actionId })}`;
};

export const findPageByPath = (pathname) =>
  PRIVATE_PAGES.find((p) => matchPath(p.path, pathname)) || null;

// Breadcrumb trail for a URL : walks up the `parent` chain from the
// current page to Home. Returns [{ label, path }] from Home → current page,
// or [] for a path that is not in PRIVATE_PAGES (e.g. the 404 page).
export const getBreadcrumbTrail = (pathname) => {
  // Ignore a trailing slash so "/repositories/" matches "/repositories".
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const trail = [];
  let page = findPageByPath(cleanPath);
  // URL values of the current page (e.g. { id: "1", evidenceId: "EV-001" }); parent pages
  // with the same parameters get them too, so "EV-001" links to /projects/1/evidence/EV-001.
  const params = (page && matchPath(page.path, cleanPath)?.params) || {};
  while (page && trail.length < PRIVATE_PAGES.length) {
    // ":familyId" → the value of that URL parameter.
    const label = page.breadcrumb.startsWith(":") ? params[page.breadcrumb.slice(1)] : page.breadcrumb;
    let path = page.path;
    try {
      path = generatePath(page.path, params);
    } catch {
      // a parameter the current URL doesn't have – keep the pattern
    }
    trail.unshift({ label, path });
    const parentPath = page.parent;
    page = parentPath ? PRIVATE_PAGES.find((p) => p.path === parentPath) || findPageByPath(parentPath) : null;
  }
  return trail;
};
