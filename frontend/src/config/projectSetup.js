// Create project wizard (S2-07) – the steps shown in the WizardStepper on each setup page.
// Step 3 (Review & activate, S2-12) gets its path when that page is built.

import { ROUTES } from "./routes";

export const PROJECT_SETUP_STEPS = [
  { id: "details", label: "Project details", path: ROUTES.PROJECT_NEW },
  { id: "scope", label: "Configure scope", path: ROUTES.PROJECT_NEW_SCOPE },
  { id: "review", label: "Review & activate", path: null },
];

export const getSetupStepPath = (stepId) =>
  PROJECT_SETUP_STEPS.find((s) => s.id === stepId)?.path || null;
