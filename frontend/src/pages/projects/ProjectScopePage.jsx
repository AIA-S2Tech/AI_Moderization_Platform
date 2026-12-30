// Screen 2: Project Scope & Configuration (S2-09). Project Scope concept, screen 2.
// One page for both uses – the route sets the mode:
//   setup  : /projects/new/scope – step 2 of Create project (WizardStepper shown)
//   change : /admin/settings/scope – Project Settings › Scope, edits the draft scope;
//            "Scope history" and Review scope open Screen 5 (review & authorize, S2-34)
// Users select deliverables, never individual AI actions; the counters update live.
// The dependency check (S2-10) re-runs on every change and warns before Review scope;
// only unmet required prerequisites block activation (enforced in S2-12).
// Data comes from services/scope.service.js (scope & methodology APIs, S2-20). The
// dependency check looks at the selection on screen; nothing is saved until Save draft
// or Review scope.

import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FiArrowRight, FiClock } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import WizardStepper from "../../components/common/WizardStepper";
import { useAppToast } from "../../components/common/Toast";
import ScopeWorkspaceCard, { ScopeWorkspaceGrid } from "../../components/scope/ScopeWorkspaceCard";
import DependencyCheckPanel from "../../components/scope/DependencyCheckPanel";
import { ROUTES } from "../../config/routes";
import { PROJECT_SETUP_STEPS, getSetupStepPath } from "../../config/projectSetup";
import { getCapabilitiesInScope } from "../../config/methodology";
import {
  checkScopeDependencies,
  getMethodologyDeliverables,
  getProject,
  getProjectScope,
  getProjectSetupDraft,
  saveProjectSetupDraft,
  saveScopeDraft,
} from "../../services/scope.service";

// Setup: the project being created. Change: the existing project's draft scope
// (or a copy of the active scope when there is no draft yet).
const loadScope = async (isSetup) => {
  if (isSetup) {
    const draft = await getProjectSetupDraft();
    return draft && { methodologyVersion: draft.methodologyVersion, deliverableIds: draft.deliverableIds || [] };
  }
  const [project, scope] = await Promise.all([getProject(), getProjectScope()]);
  return {
    methodologyVersion: project.methodologyVersion,
    deliverableIds: (scope.draft || scope.active)?.deliverableIds || [],
  };
};

const ProjectScopePage = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useAppToast();
  const isSetup = pathname === ROUTES.PROJECT_NEW_SCOPE;

  const [workspaces, setWorkspaces] = useState([]);
  const [selected, setSelected] = useState([]);
  const [methodologyVersion, setMethodologyVersion] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [savingAction, setSavingAction] = useState(null); // "draft" | "review" | "back" | null
  const [error, setError] = useState("");
  const [dependencies, setDependencies] = useState(null); // { missing, satisfied, blocking }; null until checked

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      const scope = await loadScope(isSetup);
      // The deliverables of the project's methodology version.
      const groups = scope ? await getMethodologyDeliverables({ methodologyVersion: scope.methodologyVersion }) : [];
      return [groups, scope];
    };
    load()
      .then(([groups, scope]) => {
        if (!isMounted) return;
        // Step 2 needs step 1 first – nothing saved yet means start at Project details.
        if (!scope) {
          toast.info("Enter the project details first.");
          navigate(getSetupStepPath("details"), { replace: true });
          return;
        }
        setWorkspaces(groups);
        setSelected(scope.deliverableIds);
        setMethodologyVersion(scope.methodologyVersion || "");
      })
      .catch(() => isMounted && toast.error("Could not load the project scope. Please try again."))
      .finally(() => isMounted && setIsLoading(false));
    return () => {
      isMounted = false;
    };
  }, [isSetup, navigate, toast]);

  // Dependency check – re-run on every change; only the latest result is shown.
  useEffect(() => {
    if (isLoading) return undefined;
    let isCurrent = true;
    checkScopeDependencies(selected, { isNewProject: isSetup })
      .then((result) => isCurrent && setDependencies(result))
      .catch(() => isCurrent && toast.error("Could not check the dependencies. Please try again."));
    return () => {
      isCurrent = false;
    };
  }, [selected, isLoading, isSetup, toast]);

  const handleChange = (ids) => {
    setSelected(ids);
    if (error && ids.length) setError("");
  };

  const handleAddPrerequisite = (id) => {
    if (!selected.includes(id)) handleChange([...selected, id]);
  };

  const saveSelection = (ids) => (isSetup ? saveProjectSetupDraft({ deliverableIds: ids }) : saveScopeDraft(ids));

  const run = async (action, after) => {
    setSavingAction(action);
    try {
      await saveSelection(selected);
      after?.();
    } catch (err) {
      toast.error(err?.status >= 400 && err?.status < 500 ? err.message : "Could not save the scope. Please try again.");
    } finally {
      setSavingAction(null);
    }
  };

  const handleSaveDraft = () => run("draft", () => toast.success("Scope saved as draft"));

  // Next: Review & activate (setup, S2-12) / Scope History to review & authorize (change, S2-26).
  const handleReview = () => {
    if (!selected.length) {
      setError("Select at least one deliverable.");
      return;
    }
    run("review", () => {
      navigate(isSetup ? getSetupStepPath("review") : ROUTES.PROJECT_SCOPE_HISTORY);
    });
  };

  // Going back to Project details keeps the selection.
  const handleStepClick = (stepId) => run("back", () => navigate(getSetupStepPath(stepId)));

  const totalDeliverables = workspaces.reduce((n, w) => n + w.deliverables.length, 0);
  const workspacesInScope = getCapabilitiesInScope(selected).length;
  const isSaving = savingAction !== null;

  return (
    <Stack spacing={6}>
      <PageHeader
        title={isSetup ? "Configure scope" : "Project Scope & Configuration"}
        subtitle="Select the applicable workspaces and standard deliverables."
        actions={
          isSetup ? null : (
            <Button variant="outline" leftIcon={<FiClock />} onClick={() => navigate(ROUTES.PROJECT_SCOPE_HISTORY)}>
              Scope history
            </Button>
          )
        }
      />

      {isSetup && <WizardStepper steps={PROJECT_SETUP_STEPS} currentStep="scope" onStepClick={handleStepClick} />}

      {/* Methodology v1.0 | Draft scope    3 / 5 workspaces | 8 / 13 deliverables */}
      <Card>
        {isLoading ? (
          <Skeleton h="24px" w="60%" />
        ) : (
          <Flex justify="space-between" align="center" wrap="wrap" gap={3}>
            <Text fontWeight="semibold" color="text.primary">
              Methodology {methodologyVersion}
              <Text as="span" color="text.muted" mx={2} aria-hidden="true">
                |
              </Text>
              <Text as="span" color="text.secondary" fontWeight="normal">
                Draft scope
              </Text>
            </Text>
            <Text fontWeight="semibold" color="status.success.fg" role="status" aria-live="polite">
              {workspacesInScope} / {workspaces.length} workspaces
              <Text as="span" color="text.muted" mx={2} aria-hidden="true">
                |
              </Text>
              {selected.length} / {totalDeliverables} deliverables
            </Text>
          </Flex>
        )}
      </Card>

      {isLoading ? (
        <ScopeWorkspaceGrid>
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} h="160px" borderRadius="xl" />
          ))}
        </ScopeWorkspaceGrid>
      ) : (
        <ScopeWorkspaceGrid>
          {workspaces.map((w) => (
            <ScopeWorkspaceCard key={w.capability} workspace={w} value={selected} onChange={handleChange} />
          ))}
        </ScopeWorkspaceGrid>
      )}

      <DependencyCheckPanel
        missing={dependencies?.missing}
        satisfied={dependencies?.satisfied}
        hasSelection={selected.length > 0}
        isLoading={isLoading || !dependencies}
        onAddPrerequisite={handleAddPrerequisite}
      />

      <Box>
        {error && (
          <Text role="alert" color="status.danger.fg" fontSize="sm" textAlign="right" mb={2}>
            {error}
          </Text>
        )}
        <Flex gap={3} justify="flex-end" wrap="wrap">
          <Button
            variant="outline"
            onClick={handleSaveDraft}
            isDisabled={isLoading || isSaving}
            isLoading={savingAction === "draft"}
            loadingText="Saving…"
          >
            Save draft
          </Button>
          <Button
            rightIcon={<FiArrowRight />}
            onClick={handleReview}
            isDisabled={isLoading || isSaving}
            isLoading={savingAction === "review"}
            loadingText="Saving…"
          >
            Review scope
          </Button>
        </Flex>
      </Box>
    </Stack>
  );
};

export default ProjectScopePage;
