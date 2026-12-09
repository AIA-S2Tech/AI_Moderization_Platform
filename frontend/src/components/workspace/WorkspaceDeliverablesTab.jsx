// WorkspaceDeliverablesTab (S2-13).
// "Deliverables" tab of the workspace template (Project Scope concept 4):
//   PROJECT DELIVERABLES | 2 of 3 in scope     | Approved actions – the same panel as the
//   one DeliverableCard per deliverable        |   Actions tab (scope-filtered, S2-14)
//   Recent artifacts below – existing artifacts are always shown, whatever the scope.
// Deliverables come from scope.service getWorkspaceDeliverables(); artifacts from the
// workspace data the template already loads.
//
// Props:
//   workspaceId      : workspace key, e.g. "modernizationAssessment"
//   artifacts        : recent artifacts of the workspace (workspace.service)
//   isLoading        : workspace data still loading (artifacts)
//   onActionComplete : called after an approved action runs (reload the workspace data)
//   isReadOnly       : workspace out of the project scope (S2-34) – all actions disabled
//   disabledActions  : { actionId: [deliverable names] } – actions the scope disables
//                      (workspace.service, S2-18); null while loading
//   ...rest          : props for the outer Stack
//
// Example:
//   <WorkspaceDeliverablesTab workspaceId="modernizationAssessment" artifacts={data.recentArtifacts}
//     onActionComplete={reload} />

import React, { useEffect, useState } from "react";
import { Box, Grid, Skeleton, Stack, Text } from "@chakra-ui/react";
import DeliverableCard from "../scope/DeliverableCard";
import ApprovedActionsPanel from "./ApprovedActionsPanel";
import RecentArtifactsTable from "./RecentArtifactsTable";
import { getWorkspaceDeliverables } from "../../services/scope.service";

const WorkspaceDeliverablesTab = ({
  workspaceId,
  artifacts = [],
  isLoading = false,
  onActionComplete,
  isReadOnly = false,
  disabledActions,
  ...rest
}) => {
  const [scope, setScope] = useState(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setLoadError(false);
    getWorkspaceDeliverables(workspaceId)
      .then((data) => isCurrent && setScope(data))
      .catch(() => isCurrent && setLoadError(true));
    return () => {
      isCurrent = false;
    };
  }, [workspaceId]);

  return (
    <Stack spacing={6} {...rest}>
      {/* Deliverables (left) | Approved actions (right), as in concept 4; stacked below lg. */}
      <Grid templateColumns={{ base: "1fr", lg: "2fr minmax(260px, 1fr)" }} gap={6} alignItems="start">
        <Box>
          <Text as="h3" fontSize="sm" fontWeight="bold" letterSpacing="wider" textTransform="uppercase" color="text.secondary" mb={3}>
            Project Deliverables
            {scope && (
              <Text as="span" fontWeight="semibold" textTransform="none" letterSpacing="normal">
                <Text as="span" color="text.muted" mx={2} aria-hidden="true">
                  |
                </Text>
                {scope.inScopeCount} of {scope.total} in scope
              </Text>
            )}
          </Text>

          {loadError ? (
            <Text fontSize="sm" color="status.danger.fg" role="alert">
              Could not load the project deliverables. Please try again.
            </Text>
          ) : !scope ? (
            <Stack spacing={2}>
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} h="48px" borderRadius="xl" />
              ))}
            </Stack>
          ) : (
            <Stack as="ul" spacing={2} m={0} aria-label="Project deliverables">
              {scope.deliverables.map((d) => (
                <DeliverableCard key={d.id} name={d.name} status={d.status} inScope={d.inScope} />
              ))}
            </Stack>
          )}
        </Box>

        <ApprovedActionsPanel
          workspaceId={workspaceId}
          onActionComplete={onActionComplete}
          isReadOnly={isReadOnly}
          disabledActions={disabledActions}
        />
      </Grid>

      <RecentArtifactsTable
        artifacts={artifacts}
        isLoading={isLoading}
        emptyTitle="No artifacts generated yet."
        emptyMessage="Artifacts appear here when an approved action runs."
      />
    </Stack>
  );
};

export default WorkspaceDeliverablesTab;
