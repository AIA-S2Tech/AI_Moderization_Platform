// ActionRunPanel (S2-64) – Prompt Management Screen D: run an approved action.
// Opens from the workspace Approved Actions list, in place of a plain confirm.
//   Header        : assigned prompt, evidence baseline, template; model and web access
//   Pre-checks    : project scope, eligible pinned prompt, required inputs – each pass /
//                   fail with the reason. Any fail blocks Run; nothing is substituted.
//   Project parameters: client name, system boundaries, evidence references – read-only,
//                   from the project and its evidence baseline. Required inputs: a missing
//                   one fails the inputs check.
//   Run type      : Production or Test. A test run is labelled "A test run does not
//                   authorize production use".
//   Rerun reason  : required when the action has run before (a rerun is a NEW run; the
//                   earlier runs and the accepted artifact are kept).
//   Effective instructions: preview of exactly what runs – parameters + pinned prompt text.
//   Certified inputs (S3-75): eligible certified versions to use as inputs, with the exact
//                   version recorded with the run (CertifiedInputSelector). Sending them
//                   with the run is S3-81 (API S3-69).
// Run uses the mock prompt service (runApprovedAction), which records the run. A
// production run also creates the artifact through the workspace service, as before,
// so it appears in Recent Artifacts. Run history / detail is Screen D part 2 (S2-65).
//
// Props:
//   isOpen, onClose : modal state
//   workspaceId     : workspace key, e.g. "legacyDiscovery"
//   action          : { id, label } from config/workspaces.js
//   scope           : { inScope, reason } – from the workspace data (the panel only opens
//                     for enabled actions, so normally in scope)
//   onRunComplete   : optional (run, artifact) => void after a successful run
//   rerunOf         : optional run (from run history, S2-65) to rerun – it becomes the
//                     parent run. Default: the action's latest run.
//
// Example:
//   <ActionRunPanel isOpen={Boolean(action)} onClose={close} workspaceId="legacyDiscovery"
//     action={action} scope={{ inScope: true }} onRunComplete={reload} />

import React, { useEffect, useState } from "react";
import {
  Box,
  Flex,
  HStack,
  Icon,
  Radio,
  RadioGroup,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { FiCheckCircle, FiXCircle } from "react-icons/fi";
import Modal from "../common/Modal";
import Button from "../common/Button";
import FormField from "../common/FormField";
import StatusBadge from "../common/StatusBadge";
import { useAppToast } from "../common/Toast";
import CertifiedInputSelector from "./CertifiedInputSelector";
import { RUN_KIND, TEST_RUN_NOTICE } from "../../config/prompts";
import { getActionRunPreparation, runApprovedAction } from "../../services/prompt.service";
import { getProject } from "../../services/scope.service";
import { getCertifiedInputs, runWorkspaceAction } from "../../services/workspace.service";
import { getCurrentProjectId } from "../../services/apiClient";
import { buildEffectiveInstructions } from "../../utils/promptInstructions";

// Signed-in user's name – recorded as the run's user.
const getUserName = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user"))?.user;
    const name = `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim();
    return name || user?.email || "Practitioner";
  } catch {
    return "Practitioner";
  }
};

const SectionTitle = ({ children }) => (
  <Text fontSize="xs" fontWeight="bold" letterSpacing="wider" textTransform="uppercase" color="text.primary" mb={2}>
    {children}
  </Text>
);

const Detail = ({ label, children }) => (
  <Box>
    <Text fontSize="xs" color="text.muted">
      {label}
    </Text>
    <Text fontSize="sm" color="text.primary" fontWeight="medium">
      {children}
    </Text>
  </Box>
);

const PrecheckList = ({ checks }) => (
  <Stack as="ul" listStyleType="none" spacing={2} aria-label="Pre-checks">
    {checks.map((check) => (
      <Flex
        as="li"
        key={check.id}
        gap={3}
        align="flex-start"
        p={3}
        borderRadius="lg"
        border="1px solid"
        borderColor={check.passed ? "border.default" : "red.200"}
        bg={check.passed ? "bg.surface" : "red.50"}
      >
        <Icon
          as={check.passed ? FiCheckCircle : FiXCircle}
          color={check.passed ? "green.600" : "red.600"}
          boxSize={5}
          mt="1px"
          aria-hidden="true"
        />
        <Box minW={0}>
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {check.label}: {check.passed ? "Pass" : "Fail"}
          </Text>
          <Text fontSize="sm" color="text.secondary">
            {check.reason}
          </Text>
        </Box>
      </Flex>
    ))}
  </Stack>
);

const ActionRunPanel = ({ isOpen, onClose, workspaceId, action, scope, onRunComplete, rerunOf = null }) => {
  const toast = useAppToast();
  const [prep, setPrep] = useState(null); // getActionRunPreparation() result
  const [project, setProject] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [kind, setKind] = useState(RUN_KIND.PRODUCTION);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [certifiedInputs, setCertifiedInputs] = useState(null); // eligible certified versions
  const [certifiedError, setCertifiedError] = useState(null);
  const [certifiedIds, setCertifiedIds] = useState([]); // selected ones

  const projectId = Number(getCurrentProjectId());
  const inScope = Boolean(scope?.inScope);
  const scopeReason = scope?.reason;

  // Load fresh every time the panel opens – assignments or evidence may have changed.
  useEffect(() => {
    if (!isOpen || !action) return undefined;
    let isCurrent = true;
    setPrep(null);
    setProject(null);
    setLoadError(null);
    setKind(RUN_KIND.PRODUCTION);
    setReason("");
    setReasonError("");
    setCertifiedInputs(null);
    setCertifiedError(null);
    setCertifiedIds([]);
    // Certified inputs are optional: a failed list does not block the run.
    getCertifiedInputs()
      .then((items) => isCurrent && setCertifiedInputs(items))
      .catch((err) => isCurrent && setCertifiedError(err.message || "Please try again."));
    // The project first: its client name and system boundaries are required inputs.
    getProject()
      .then((currentProject) =>
        getActionRunPreparation(projectId, action.id, {
          scope: { inScope, reason: scopeReason },
          parameters: { clientName: currentProject?.client, systemBoundaries: currentProject?.system },
        }).then((preparation) => [preparation, currentProject])
      )
      .then(([preparation, currentProject]) => {
        if (!isCurrent) return;
        setPrep(preparation);
        setProject(currentProject);
      })
      .catch((err) => isCurrent && setLoadError(err));
    return () => {
      isCurrent = false;
    };
  }, [isOpen, action, projectId, inScope, scopeReason]);

  if (!action) return null;

  const isLoading = !prep && !loadError;
  // The run this one repeats: the one picked in run history, else the latest run.
  const previousRun = prep ? rerunOf || prep.previousRun : null;
  const isRerun = Boolean(previousRun);
  const isTest = kind === RUN_KIND.TEST;
  const parameters = {
    clientName: project?.client,
    systemBoundaries: project?.system,
    evidenceReferences: prep?.evidence?.references || [],
  };

  const handleRun = async () => {
    if (isRerun && !reason.trim()) {
      setReasonError("Enter the reason for the rerun");
      return;
    }
    setIsRunning(true);
    try {
      const run = await runApprovedAction(projectId, action.id, {
        kind,
        user: getUserName(),
        parentRunId: previousRun?.id || null,
        reason,
        scope: { inScope, reason: scopeReason },
        parameters: { clientName: parameters.clientName, systemBoundaries: parameters.systemBoundaries },
      });
      // A production run stores its output as a new artifact (workspace service, as before).
      const artifact = isTest ? null : await runWorkspaceAction(workspaceId, action);
      toast.success(
        isTest
          ? `Test run ${run.id} recorded. ${TEST_RUN_NOTICE}`
          : `${run.id} started – "${artifact.name}" added to Recent Artifacts.`
      );
      if (onRunComplete) onRunComplete(run, artifact);
      onClose();
    } catch (err) {
      // Mock service errors and 4xx API errors say why; anything else gets a general message.
      const message = err && (err.status == null || (err.status >= 400 && err.status < 500)) ? err.message : "Please try again.";
      toast.error(`Couldn't run '${action.label}'. ${message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const footer = (
    <>
      <Button variant="outline" onClick={onClose} isDisabled={isRunning}>
        Cancel
      </Button>
      <Button
        onClick={handleRun}
        isDisabled={!prep?.canRun || isRunning}
        isLoading={isRunning}
        loadingText="Running…"
      >
        {isTest ? "Run test" : isRerun ? "Rerun" : "Run"}
      </Button>
    </>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Run '${action.label}'`} size="3xl" scrollBehavior="inside" footer={footer}>
      {isLoading && (
        <Flex align="center" justify="center" gap={3} py={10} role="status">
          <Spinner color="brand.primary" />
          <Text>Checking scope, prompt and inputs…</Text>
        </Flex>
      )}

      {loadError && (
        <Text color="text.alert" py={6} role="alert">
          Couldn't load the run details. Close the panel and try again.
        </Text>
      )}

      {prep && (
        <Stack spacing={6}>
          {/* What runs – Screen 4 header */}
          <Box p={4} borderRadius="lg" bg="bg.subtle">
            <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
              <Detail label="Assigned prompt">
                {prep.prompt ? `${prep.prompt.familyId} ${prep.prompt.version}` : "None eligible"}
              </Detail>
              <Detail label="Evidence baseline">{prep.evidence?.version || "None authorized"}</Detail>
              <Detail label="Template">{prep.template?.version || "—"}</Detail>
              <Detail label="Deliverable">{prep.deliverableName || "—"}</Detail>
              <Detail label="Model">{prep.model.label}</Detail>
              <Detail label="External web access">{prep.model.webAccess ? "Enabled" : "Disabled"}</Detail>
            </SimpleGrid>
          </Box>

          <Box>
            <SectionTitle>Pre-checks</SectionTitle>
            <PrecheckList checks={prep.checks} />
            {!prep.canRun && (
              <Text mt={2} fontSize="sm" color="text.alert" role="alert">
                Run is blocked until every pre-check passes. No other prompt or input is used instead.
              </Text>
            )}
          </Box>

          <Box>
            <SectionTitle>Project parameters</SectionTitle>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
              <Detail label="Client name">{parameters.clientName || "Not set"}</Detail>
              <Detail label="System boundaries">{parameters.systemBoundaries || "Not set"}</Detail>
            </SimpleGrid>
            <Box mt={3}>
              <Text fontSize="xs" color="text.muted">
                Evidence references
              </Text>
              {parameters.evidenceReferences.length ? (
                <Stack as="ul" spacing={0} pl={4} fontSize="sm" color="text.primary">
                  {parameters.evidenceReferences.map((ref) => (
                    <Text as="li" key={ref}>
                      {ref}
                    </Text>
                  ))}
                </Stack>
              ) : (
                <Text fontSize="sm" color="text.primary">
                  None – no authorized evidence baseline
                </Text>
              )}
            </Box>
          </Box>

          <Box>
            <SectionTitle>Certified inputs</SectionTitle>
            <CertifiedInputSelector
              items={certifiedInputs || []}
              selectedIds={certifiedIds}
              onChange={setCertifiedIds}
              isLoading={!certifiedInputs && !certifiedError}
              error={certifiedError}
              isDisabled={!prep.canRun}
            />
          </Box>

          <Box>
            <SectionTitle>Run type</SectionTitle>
            <RadioGroup value={kind} onChange={setKind} isDisabled={!prep.canRun}>
              <HStack spacing={6}>
                <Radio value={RUN_KIND.PRODUCTION}>Production run</Radio>
                <Radio value={RUN_KIND.TEST}>Test run</Radio>
              </HStack>
            </RadioGroup>
            <HStack mt={2} spacing={2} align="center">
              <StatusBadge status={isTest ? "Test run" : "Production run"} size="sm" />
              <Text fontSize="sm" color="text.secondary">
                {isTest
                  ? TEST_RUN_NOTICE
                  : "The output is stored as a new artifact version for review. It is not accepted automatically."}
              </Text>
            </HStack>
          </Box>

          {isRerun && (
            <FormField
              label="Rerun reason"
              isRequired
              error={reasonError}
              helpText={`Rerun of ${previousRun.id} (prompt ${previousRun.promptVersion || "—"}, ${previousRun.disposition || previousRun.status}). A rerun is a new run – earlier runs and the accepted artifact are kept.`}
            >
              <Textarea
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError("");
                }}
                placeholder="e.g. Improved prompt instructions"
                rows={2}
                maxLength={300}
                borderColor="border.default"
                isDisabled={!prep.canRun}
              />
            </FormField>
          )}

          <Box>
            <SectionTitle>Effective instructions (preview)</SectionTitle>
            {prep.prompt ? (
              <Box
                as="pre"
                aria-label="Effective instructions"
                tabIndex={0}
                maxH="240px"
                overflowY="auto"
                p={3}
                borderRadius="lg"
                border="1px solid"
                borderColor="border.default"
                bg="bg.subtle"
                fontFamily="mono"
                fontSize="xs"
                color="text.primary"
                whiteSpace="pre-wrap"
                wordBreak="break-word"
              >
                {buildEffectiveInstructions(prep.instructions, parameters)}
              </Box>
            ) : (
              <Text fontSize="sm" color="text.secondary">
                No preview – there is no eligible pinned prompt for this action.
              </Text>
            )}
          </Box>
        </Stack>
      )}
    </Modal>
  );
};

export default ActionRunPanel;
