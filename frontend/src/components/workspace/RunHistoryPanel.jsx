// RunHistoryPanel (S2-65) – Prompt Management Screen D part 2: "Execution history"
// in the workspace Actions tab, under the approved actions (concept screen 4).
// One row per run of this workspace's actions, newest first: run ID, action, prompt
// version, model as exposed, status, user / time, output, rerun reason, parent run.
// Failed and test runs are kept and shown. The accepted artifact is marked explicitly –
// a newer output is never accepted automatically.
// Clicking a row opens RunDetailDrawer (the full execution record). Rerun there opens
// ActionRunPanel (pre-checks again, reason required) and creates a NEW run.
//
// Props:
//   workspaceId     : workspace key, e.g. "legacyDiscovery"
//   refreshKey      : change it to load the history again (e.g. after a run)
//   isReadOnly      : workspace out of the project scope – Rerun disabled
//   disabledActions : { actionId: [...] } from the workspace data – those actions can't rerun
//   onRunComplete   : optional () => void after a rerun (reload the workspace)
//   actionId        : optional – show only this action's runs (opened from a Project Prompt
//                     Assignments row, Screen 3 → Screen D); the panel scrolls into view
//   onShowAllRuns   : with actionId – "Show all runs" clears the filter

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Box, HStack, Link, Text } from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import DataTable from "../common/DataTable";
import StatusBadge from "../common/StatusBadge";
import EmptyState from "../common/EmptyState";
import Button from "../common/Button";
import { VersionChip } from "../prompts/PromptBadges";
import ActionRunPanel from "./ActionRunPanel";
import RunDetailDrawer from "./RunDetailDrawer";
import { RUN_KIND } from "../../config/prompts";
import { ROUTES } from "../../config/routes";
import { getWorkspaceConfig } from "../../config/workspaces";
import { getPromptActionLabel, getPromptRuns } from "../../services/prompt.service";
import { getCurrentProjectId } from "../../services/apiClient";
import { formatDateTime } from "../../utils/date";

const NONE = "—";

const COLUMNS = [
  { key: "id", header: "Run ID", render: (run) => <Text fontWeight="semibold">{run.id}</Text> },
  { key: "actionLabel", header: "Action" },
  {
    key: "promptVersion",
    header: "Prompt",
    render: (run) => (run.promptVersion ? <VersionChip version={run.promptVersion} size="sm" /> : NONE),
  },
  { key: "model", header: "Model", render: (run) => run.model || NONE },
  {
    key: "status",
    header: "Status",
    render: (run) => (
      <HStack spacing={1} wrap="wrap">
        <StatusBadge status={run.status} size="sm" />
        {run.kind === RUN_KIND.TEST && <StatusBadge status="Test run" size="sm" />}
      </HStack>
    ),
  },
  {
    key: "startedAt",
    header: "User / time",
    render: (run) => (
      <Box>
        <Text fontSize="sm">{run.user || NONE}</Text>
        <Text fontSize="xs" color="text.muted">
          {formatDateTime(run.startedAt)}
        </Text>
      </Box>
    ),
  },
  {
    key: "output",
    header: "Output",
    render: (run) =>
      run.output ? (
        <Box>
          <Link
            as={RouterLink}
            to={ROUTES.ARTIFACT_REPOSITORY}
            color="navy.800"
            textDecoration="underline"
            onClick={(e) => e.stopPropagation()} // the link, not the row
          >
            {run.output.artifactName} {run.output.version}
          </Link>
          {run.disposition && (
            <Box mt={1}>
              <StatusBadge status={run.disposition} size="sm" />
            </Box>
          )}
        </Box>
      ) : (
        "No output"
      ),
  },
  { key: "reason", header: "Rerun reason", render: (run) => (run.parentRunId ? run.reason || NONE : NONE) },
  { key: "parentRunId", header: "Parent run", render: (run) => run.parentRunId || NONE },
];

const RunHistoryPanel = ({
  workspaceId,
  refreshKey = 0,
  isReadOnly = false,
  disabledActions = {},
  onRunComplete,
  actionId = null,
  onShowAllRuns,
}) => {
  const config = getWorkspaceConfig(workspaceId);
  const panelRef = useRef(null);
  const projectId = Number(getCurrentProjectId());
  const [runs, setRuns] = useState(null); // null until loaded
  const [error, setError] = useState(null);
  const [ownRefresh, setOwnRefresh] = useState(0);
  const [openRunId, setOpenRunId] = useState(null);
  const [rerun, setRerun] = useState(null); // { action, run } while the run panel is open

  useEffect(() => {
    let isCurrent = true;
    setError(null);
    getPromptRuns(projectId, { capability: workspaceId, actionId: actionId || undefined })
      .then((list) => isCurrent && setRuns(list))
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [projectId, workspaceId, actionId, refreshKey, ownRefresh]);

  // Opened for one action: bring the execution history into view.
  useEffect(() => {
    if (actionId && panelRef.current) panelRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [actionId]);

  // Why Rerun is not allowed for a run (null = allowed).
  const rerunDisabledReason = useCallback(
    (run) => {
      if (!run) return null;
      if (isReadOnly) return "Out of scope – this workspace is not in the project scope.";
      if (!disabledActions) return "Checking the project scope…";
      if (disabledActions[run.actionId]) return "Out of scope – this action is disabled by the project scope.";
      if (!(config?.actions || []).some((a) => a.id === run.actionId)) {
        return "This action can't be run from this workspace yet.";
      }
      return null;
    },
    [config, isReadOnly, disabledActions]
  );

  const openRun = (runs || []).find((r) => r.id === openRunId) || null;

  const startRerun = (run) => {
    const action = config.actions.find((a) => a.id === run.actionId);
    setOpenRunId(null);
    setRerun({ action, run });
  };

  if (!config) return null;

  return (
    <Box ref={panelRef} scrollMarginTop="80px">
      <Text
        as="h3"
        fontSize="sm"
        fontWeight="bold"
        letterSpacing="wider"
        textTransform="uppercase"
        color={config.theme === "red" ? "red.500" : "navy.800"}
        mb={3}
      >
        Execution history
      </Text>

      {actionId && (
        <HStack spacing={2} mb={3} wrap="wrap">
          <Text fontSize="sm" color="text.secondary">
            Showing the runs of <strong>{getPromptActionLabel(actionId)}</strong>
          </Text>
          {onShowAllRuns && (
            <Button variant="ghost" size="sm" onClick={onShowAllRuns}>
              Show all runs
            </Button>
          )}
        </HStack>
      )}

      {error ? (
        <EmptyState
          title="Couldn't load the execution history"
          message="Please try again."
          actionLabel="Retry"
          onAction={() => setOwnRefresh((n) => n + 1)}
        />
      ) : (
        <DataTable
          columns={COLUMNS}
          data={runs || []}
          rowKey="id"
          isLoading={!runs}
          loadingRows={3}
          onRowClick={(run) => setOpenRunId(run.id)}
          minWidth="1000px"
          isOutlined
          size="sm"
          ariaLabel="Execution history"
          emptyState={
            <EmptyState
              title="No runs yet"
              message={
                actionId
                  ? "Runs of this action appear here, including test and failed runs."
                  : "Runs of this workspace's approved actions appear here, including test and failed runs."
              }
            />
          }
        />
      )}

      <Text textStyle="caption" mt={3}>
        Select a run to inspect exact instructions, model/settings, inputs and outputs. A rerun never automatically
        replaces an accepted artifact.
      </Text>

      <RunDetailDrawer
        runId={openRunId}
        onClose={() => setOpenRunId(null)}
        onOpenRun={setOpenRunId}
        onRerun={startRerun}
        rerunDisabledReason={rerunDisabledReason(openRun)}
      />

      <ActionRunPanel
        isOpen={Boolean(rerun)}
        onClose={() => setRerun(null)}
        workspaceId={workspaceId}
        action={rerun?.action || null}
        rerunOf={rerun?.run || null}
        scope={{ inScope: true }}
        onRunComplete={() => {
          setOwnRefresh((n) => n + 1);
          if (onRunComplete) onRunComplete();
        }}
      />
    </Box>
  );
};

export default RunHistoryPanel;
