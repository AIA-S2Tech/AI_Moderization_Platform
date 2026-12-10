// Setup step 3: Review & activate (S2-12). Route /projects/new/review.
// Read-only summary of the project being created – project details, the selected
// workspaces and deliverables, and the dependency warnings – before activation.
//   Back to scope    – returns to step 2 (selection kept)
//   Activate project – ConfirmDialog → creates scope v1.0 as Active, makes the project
//                      Active and opens Project Home. Disabled while a required
//                      prerequisite is missing (only required ones block, S2-10).
//                      Only the project lead (or an approver) may activate – the API
//                      refuses anyone else and its message is shown.
// No mockup yet (design text only) – layout follows screens 1 and 2.
// Data comes from services/scope.service.js (projects, scope & methodology APIs, S2-20).

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Flex, SimpleGrid, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FiArrowLeft, FiCheckCircle, FiEdit2 } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import SectionCard from "../../components/common/SectionCard";
import Button from "../../components/common/Button";
import StatusBadge from "../../components/common/StatusBadge";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import WizardStepper from "../../components/common/WizardStepper";
import { useAppToast } from "../../components/common/Toast";
import DependencyCheckPanel from "../../components/scope/DependencyCheckPanel";
import { ROUTES } from "../../config/routes";
import { PROJECT_SETUP_STEPS, getSetupStepPath } from "../../config/projectSetup";
import {
  activateProjectSetup,
  checkScopeDependencies,
  getMethodologyDeliverables,
  getProjectLeads,
  getProjectSetupDraft,
} from "../../services/scope.service";

const EditButton = ({ label, onClick }) => (
  <Button variant="ghost" size="sm" leftIcon={<FiEdit2 />} onClick={onClick} aria-label={label}>
    Edit
  </Button>
);

// One label / value pair in the Project details summary.
const DetailItem = ({ label, children }) => (
  <Box>
    <Text as="dt" textStyle="caption" mb={1}>
      {label}
    </Text>
    <Box as="dd" m={0} fontSize="sm" fontWeight="semibold" color="text.primary">
      {children}
    </Box>
  </Box>
);

// One workspace in the Scope summary: its selected deliverables, or Out of Scope.
const WorkspaceSummary = ({ workspace, selected }) => {
  const { step, label, deliverables } = workspace;
  const chosen = deliverables.filter((d) => selected.includes(d.id));
  const isInScope = chosen.length > 0;

  return (
    <Box as="li" py={3} borderTop="1px solid" borderColor="border.default" _first={{ borderTop: "none", pt: 0 }}>
      <Flex justify="space-between" align="center" gap={3} wrap="wrap">
        <Text fontSize="sm" fontWeight="semibold" color={isInScope ? "text.primary" : "text.muted"}>
          {step}. {label}
        </Text>
        {isInScope ? (
          <Text textStyle="caption">
            {chosen.length} of {deliverables.length} deliverables
          </Text>
        ) : (
          <StatusBadge status="Out of Scope" size="sm" />
        )}
      </Flex>
      {isInScope && (
        <Box as="ul" listStyleType="none" m={0} mt={2} pl={4}>
          {chosen.map((d) => (
            <Flex as="li" key={d.id} align="center" gap={2} fontSize="sm" color="text.secondary" py={0.5}>
              <Box as={FiCheckCircle} color="status.success.fg" flexShrink={0} aria-hidden="true" />
              {d.name}
            </Flex>
          ))}
        </Box>
      )}
    </Box>
  );
};

const ProjectReviewPage = () => {
  const navigate = useNavigate();
  const toast = useAppToast();

  const [draft, setDraft] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [leadName, setLeadName] = useState("");
  const [dependencies, setDependencies] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isActivating, setIsActivating] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      const project = await getProjectSetupDraft();
      if (!isMounted) return;
      // Step 3 needs steps 1 and 2 first.
      if (!project) {
        toast.info("Enter the project details first.");
        navigate(getSetupStepPath("details"), { replace: true });
        return;
      }
      if (!project.deliverableIds?.length) {
        toast.info("Select the project scope first.");
        navigate(getSetupStepPath("scope"), { replace: true });
        return;
      }
      const [groups, leads, deps] = await Promise.all([
        getMethodologyDeliverables({ methodologyVersion: project.methodologyVersion }),
        getProjectLeads(),
        checkScopeDependencies(project.deliverableIds, { isNewProject: true }),
      ]);
      if (!isMounted) return;
      setDraft(project);
      setWorkspaces(groups);
      setLeadName(project.leadName || leads.find((l) => l.id === project.leadId)?.name || "—");
      setDependencies(deps);
      setIsLoading(false);
    };
    load().catch(() => {
      if (!isMounted) return;
      toast.error("Could not load the project. Please try again.");
      setIsLoading(false);
    });
    return () => {
      isMounted = false;
    };
  }, [navigate, toast]);

  const goToStep = (stepId) => navigate(getSetupStepPath(stepId));

  const handleActivate = async () => {
    setIsActivating(true);
    try {
      const project = await activateProjectSetup();
      toast.success(`${project.name} is now active`);
      navigate(ROUTES.DASHBOARD);
    } catch (e) {
      toast.error(e?.message || "Could not activate the project. Please try again.");
      setIsActivating(false);
      setIsConfirmOpen(false);
    }
  };

  const selected = draft?.deliverableIds || [];
  const totalDeliverables = workspaces.reduce((n, w) => n + w.deliverables.length, 0);
  const workspacesInScope = workspaces.filter((w) => w.deliverables.some((d) => selected.includes(d.id))).length;
  const isBlocked = Boolean(dependencies?.blocking);

  return (
    <Stack spacing={6}>
      <PageHeader title="Review & activate" subtitle="Check the project details and scope before activating the project." />

      <WizardStepper steps={PROJECT_SETUP_STEPS} currentStep="review" onStepClick={goToStep} />

      <SectionCard
        title="Project details"
        actions={<EditButton label="Edit project details" onClick={() => goToStep("details")} />}
      >
        {isLoading ? (
          <Skeleton h="96px" />
        ) : (
          draft && (
            <SimpleGrid as="dl" columns={{ base: 1, md: 2, lg: 3 }} spacingX={6} spacingY={4}>
              <DetailItem label="Client">{draft.client}</DetailItem>
              <DetailItem label="Project name">{draft.name}</DetailItem>
              <DetailItem label="System / application">{draft.system}</DetailItem>
              <DetailItem label="Methodology version">{draft.methodologyVersion}</DetailItem>
              <DetailItem label="Project lead">{leadName}</DetailItem>
              <DetailItem label="Project status">
                <Flex align="center" gap={2} wrap="wrap">
                  <StatusBadge status="Draft" />
                  <Text as="span" textStyle="caption" fontWeight="normal">
                    Becomes Active on activation
                  </Text>
                </Flex>
              </DetailItem>
            </SimpleGrid>
          )
        )}
      </SectionCard>

      <SectionCard
        title="Scope"
        subtitle={
          isLoading
            ? undefined
            : `Methodology ${draft?.methodologyVersion || ""} | ${workspacesInScope} / ${workspaces.length} workspaces | ${selected.length} / ${totalDeliverables} deliverables`
        }
        actions={<EditButton label="Edit scope" onClick={() => goToStep("scope")} />}
      >
        {isLoading ? (
          <Stack spacing={3}>
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} h="24px" />
            ))}
          </Stack>
        ) : (
          <Box as="ul" listStyleType="none" m={0}>
            {workspaces.map((w) => (
              <WorkspaceSummary key={w.capability} workspace={w} selected={selected} />
            ))}
          </Box>
        )}
      </SectionCard>

      <DependencyCheckPanel
        missing={dependencies?.missing}
        satisfied={dependencies?.satisfied}
        isLoading={isLoading}
      />

      <Box>
        {isBlocked && (
          <Text role="alert" color="status.danger.fg" fontSize="sm" textAlign="right" mb={2}>
            Add the required inputs on Configure scope before activating.
          </Text>
        )}
        <Flex gap={3} justify="flex-end" wrap="wrap">
          <Button variant="outline" leftIcon={<FiArrowLeft />} onClick={() => goToStep("scope")} isDisabled={isActivating}>
            Back to scope
          </Button>
          <Button onClick={() => setIsConfirmOpen(true)} isDisabled={isLoading || !draft || isBlocked || isActivating}>
            Activate project
          </Button>
        </Flex>
      </Box>

      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleActivate}
        isConfirmLoading={isActivating}
        title={`Activate ${draft?.name || "project"}?`}
        message={`This creates scope v1.0 with ${selected.length} ${selected.length === 1 ? "deliverable" : "deliverables"} as the active scope and makes the project Active. Later changes go through Project Settings › Scope.`}
        confirmLabel="Activate"
      />
    </Stack>
  );
};

export default ProjectReviewPage;
