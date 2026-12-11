// RunDetailDrawer (S2-65) – Prompt Management Screen D part 2: one run's minimum
// execution record (Functional Design Principles – "Minimum execution record").
//   Summary      : status, run type, output and whether it is the accepted artifact
//   Prompt       : assignment baseline, exact prompt version (+ its version record,
//                  VersionHistoryList read-only, S2-58) and the effective instructions
//   Inputs       : evidence baseline and sources, input artifacts, template version
//   Settings     : model as exposed, settings, tools / web permissions, pre-checks
//   Time & cost  : recorded where available
//   Review       : review / validation, rerun reason, parent run
// Rerun opens the run panel (pre-checks again) and creates a NEW run; earlier runs and
// outputs are kept. Secrets (API keys) are never stored in a run, so never shown.
//
// Props:
//   runId        : run to show (null = closed)
//   onClose      : () => void
//   onOpenRun    : (runId) => void – open another run, e.g. the parent run
//   onRerun      : (run) => void – omit to hide Rerun
//   rerunDisabledReason : text when Rerun is not allowed (out of scope, read-only)

import React, { useEffect, useState } from "react";
import {
  Box,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  HStack,
  Icon,
  Link,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { FiCheckCircle, FiXCircle } from "react-icons/fi";
import Button from "../common/Button";
import StatusBadge from "../common/StatusBadge";
import VersionHistoryList from "../prompts/VersionHistoryList";
import { RUN_KIND, RUN_STATUS, TEST_RUN_NOTICE } from "../../config/prompts";
import { ROUTES } from "../../config/routes";
import { getPromptFamily, getPromptRun } from "../../services/prompt.service";
import { formatDateTime } from "../../utils/date";

const NOT_RECORDED = "Not recorded";

const Section = ({ title, children }) => (
  <Box as="section" aria-label={title}>
    <Text fontSize="xs" fontWeight="bold" letterSpacing="wider" textTransform="uppercase" color="text.primary" mb={2}>
      {title}
    </Text>
    {children}
  </Box>
);

const Detail = ({ label, children }) => (
  <Box minW={0}>
    <Text fontSize="xs" color="text.muted">
      {label}
    </Text>
    <Text as="div" fontSize="sm" color="text.primary" fontWeight="medium" wordBreak="break-word">
      {children ?? NOT_RECORDED}
    </Text>
  </Box>
);

const PlainList = ({ items, emptyText }) =>
  items?.length ? (
    <Stack as="ul" spacing={0} pl={4} fontSize="sm" color="text.primary">
      {items.map((item) => (
        <Text as="li" key={item}>
          {item}
        </Text>
      ))}
    </Stack>
  ) : (
    <Text fontSize="sm" color="text.secondary">
      {emptyText}
    </Text>
  );

const yesNo = (value) => (value ? "Enabled" : "Disabled");

const settingsText = (settings) =>
  settings && Object.keys(settings).length
    ? Object.entries(settings)
        .map(([key, value]) => `${key}: ${value}`)
        .join(", ")
    : null;

const durationText = (run) => {
  if (run.durationSec != null) return `${run.durationSec} s`;
  if (run.durationMs != null) return `${Math.round(run.durationMs / 1000)} s`;
  return null;
};

const RunDetailDrawer = ({ runId, onClose, onOpenRun, onRerun, rerunDisabledReason }) => {
  const [run, setRun] = useState(null);
  const [versions, setVersions] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!runId) return undefined;
    let isCurrent = true;
    setRun(null);
    setVersions([]);
    setError(null);
    getPromptRun(runId)
      .then((record) => {
        if (!isCurrent) return null;
        setRun(record);
        return getPromptFamily(record.familyId).then((family) => isCurrent && setVersions(family.versions));
      })
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [runId]);

  const isTest = run?.kind === RUN_KIND.TEST;
  const isFailed = run?.status === RUN_STATUS.FAILED;

  const rerunButton = onRerun && run && (
    <Button onClick={() => onRerun(run)} isDisabled={Boolean(rerunDisabledReason)}>
      Rerun
    </Button>
  );

  return (
    <Drawer isOpen={Boolean(runId)} onClose={onClose} placement="right" size="lg">
      <DrawerOverlay />
      <DrawerContent>
        <DrawerCloseButton aria-label="Close run details" />
        <DrawerHeader borderBottom="1px solid" borderColor="border.default">
          <Text fontSize="lg" fontWeight="bold" color="text.primary">
            {runId}
          </Text>
          {run && (
            <Text fontSize="sm" fontWeight="normal" color="text.secondary">
              {run.actionLabel} · {formatDateTime(run.startedAt)} · {run.user || NOT_RECORDED}
            </Text>
          )}
        </DrawerHeader>

        <DrawerBody py={5}>
          {error && (
            <Text color="text.alert" role="alert">
              Couldn't load this run. Close the panel and try again.
            </Text>
          )}

          {!run && !error && (
            <Stack spacing={3} role="status" aria-label="Loading run details">
              <Skeleton h="60px" borderRadius="lg" />
              <Skeleton h="120px" borderRadius="lg" />
              <Skeleton h="120px" borderRadius="lg" />
            </Stack>
          )}

          {run && (
            <Stack spacing={6}>
              {/* Summary */}
              <Box p={4} borderRadius="lg" bg="bg.subtle">
                <HStack spacing={2} wrap="wrap" mb={3}>
                  <StatusBadge status={run.status} size="sm" />
                  <StatusBadge status={isTest ? "Test run" : "Production run"} size="sm" />
                  {run.disposition && <StatusBadge status={run.disposition} size="sm" />}
                </HStack>
                {run.accepted ? (
                  <Flex gap={2} align="center">
                    <Icon as={FiCheckCircle} color="green.600" aria-hidden="true" />
                    <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                      Accepted artifact for this deliverable
                    </Text>
                  </Flex>
                ) : (
                  <Text fontSize="sm" color="text.secondary">
                    {isTest
                      ? TEST_RUN_NOTICE
                      : "Not the accepted artifact. A newer output is never accepted automatically."}
                  </Text>
                )}
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mt={3}>
                  <Detail label="Output">
                    {run.output ? (
                      <Link as={RouterLink} to={ROUTES.ARTIFACT_REPOSITORY} color="navy.800" textDecoration="underline">
                        {run.output.artifactName} {run.output.version}
                      </Link>
                    ) : (
                      "No output"
                    )}
                  </Detail>
                  <Detail label="Deliverable / action">{run.actionLabel}</Detail>
                </SimpleGrid>
                {isFailed && run.error && (
                  <Flex gap={2} align="flex-start" mt={3}>
                    <Icon as={FiXCircle} color="red.600" mt="2px" aria-hidden="true" />
                    <Text fontSize="sm" color="text.primary">
                      {run.error}
                    </Text>
                  </Flex>
                )}
              </Box>

              <Section title="Prompt">
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mb={3}>
                  <Detail label="Assignment baseline">{run.assignmentBaseline}</Detail>
                  <Detail label="Exact prompt version">
                    {run.familyId} {run.promptVersion}
                  </Detail>
                </SimpleGrid>
                {versions.length > 0 && (
                  <VersionHistoryList
                    versions={versions}
                    selectedId={run.versionId}
                    title={`${run.familyId} versions (this run: ${run.promptVersion})`}
                    mb={3}
                  />
                )}
                <Text fontSize="xs" color="text.muted" mb={1}>
                  Effective instructions (as sent)
                </Text>
                {run.effectiveInstructions ? (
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
                    {run.effectiveInstructions}
                  </Box>
                ) : (
                  <Text fontSize="sm" color="text.secondary">
                    {NOT_RECORDED}
                  </Text>
                )}
              </Section>

              <Section title="Inputs">
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mb={3}>
                  <Detail label="Evidence baseline">{run.evidence?.version}</Detail>
                  <Detail label="Template">
                    {run.template ? `${run.template.id} ${run.template.version}` : null}
                  </Detail>
                </SimpleGrid>
                <Text fontSize="xs" color="text.muted">
                  Evidence sources
                </Text>
                <PlainList items={run.evidenceSources} emptyText={NOT_RECORDED} />
                <Text fontSize="xs" color="text.muted" mt={3}>
                  Input artifacts
                </Text>
                <PlainList
                  items={(run.inputArtifacts || []).map((a) => `${a.name} ${a.version}`)}
                  emptyText="None"
                />
              </Section>

              <Section title="Model & settings">
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                  <Detail label="Model (as exposed)">{run.model}</Detail>
                  <Detail label="Settings">{settingsText(run.settings)}</Detail>
                  <Detail label="Tools">{run.permissions ? yesNo(run.permissions.tools) : null}</Detail>
                  <Detail label="External web access">{run.permissions ? yesNo(run.permissions.web) : null}</Detail>
                </SimpleGrid>
                {run.prechecks?.length > 0 && (
                  <>
                    <Text fontSize="xs" color="text.muted" mt={3}>
                      Pre-checks
                    </Text>
                    <Stack as="ul" listStyleType="none" spacing={1} aria-label="Pre-checks">
                      {run.prechecks.map((check) => (
                        <Flex as="li" key={check.id} gap={2} align="flex-start" fontSize="sm">
                          <Icon
                            as={check.passed ? FiCheckCircle : FiXCircle}
                            color={check.passed ? "green.600" : "red.600"}
                            mt="3px"
                            aria-hidden="true"
                          />
                          <Text color="text.primary">
                            <Text as="span" fontWeight="semibold">
                              {check.label}: {check.passed ? "Pass" : "Fail"}
                            </Text>{" "}
                            – {check.reason}
                          </Text>
                        </Flex>
                      ))}
                    </Stack>
                  </>
                )}
              </Section>

              <Section title="Time & cost">
                <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
                  <Detail label="Started">{formatDateTime(run.startedAt, null)}</Detail>
                  <Detail label="Duration">{durationText(run)}</Detail>
                  <Detail label="Cost">{run.cost}</Detail>
                </SimpleGrid>
              </Section>

              <Section title="Review & lineage">
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                  <Detail label="Review / validation">{run.review}</Detail>
                  <Detail label={run.parentRunId ? "Rerun reason" : "Reason"}>{run.reason || null}</Detail>
                  <Detail label="Parent run">
                    {run.parentRunId ? (
                      <Link
                        as="button"
                        type="button"
                        color="navy.800"
                        textDecoration="underline"
                        onClick={() => onOpenRun(run.parentRunId)}
                      >
                        {run.parentRunId}
                      </Link>
                    ) : (
                      "None"
                    )}
                  </Detail>
                </SimpleGrid>
              </Section>

              <Text fontSize="xs" color="text.muted">
                API keys and other secrets are never stored in a run record. Traceability supports investigation; it
                does not guarantee identical model output on a rerun.
              </Text>
            </Stack>
          )}
        </DrawerBody>

        {rerunButton && (
          <DrawerFooter borderTop="1px solid" borderColor="border.default" gap={3}>
            <Text fontSize="xs" color="text.secondary" flex="1">
              A rerun needs a reason and creates a new run. This run and its output are kept.
            </Text>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {rerunDisabledReason ? (
              <Tooltip label={rerunDisabledReason} hasArrow>
                <Box as="span" display="inline-block" tabIndex={0}>
                  {rerunButton}
                </Box>
              </Tooltip>
            ) : (
              rerunButton
            )}
          </DrawerFooter>
        )}
      </DrawerContent>
    </Drawer>
  );
};

export default RunDetailDrawer;
