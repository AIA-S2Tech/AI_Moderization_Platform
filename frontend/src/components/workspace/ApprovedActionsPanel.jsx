// ApprovedActionsPanel (T-15).
// "APPROVED ACTIONS" title in the workspace theme colour + one ActionListItem per
// action in config/workspaces.js. Click → ConfirmDialog "Run '<action>'?" →
// workspace service → Toast. The list comes only from config.
// Scope (S2-14): an action that only out-of-scope deliverables use is disabled, with a
// tooltip naming them. Shared prerequisite actions stay available when an in-scope
// deliverable needs them; actions no deliverable uses are never restricted.
// Nothing is hidden, and existing artifacts are never affected.
//
// Props:
//   workspaceId      : workspace key, e.g. "legacyDiscovery"
//   isReadOnly       : the whole workspace is out of the project scope (S2-34) – every
//                      action is disabled
//   title            : section title (default "Approved Actions")
//   onActionComplete : optional (artifact, action) => void – after a successful run,
//                      e.g. reload Recent Artifacts
//   ...rest          : props for the outer box
//
// Example:
//   <ApprovedActionsPanel workspaceId="legacyDiscovery" onActionComplete={reload} />

import React, { useEffect, useState } from "react";
import { Box, Text, Tooltip, VStack, VisuallyHidden } from "@chakra-ui/react";
import ActionListItem from "../common/ActionListItem";
import ConfirmDialog from "../common/ConfirmDialog";
import { useAppToast } from "../common/Toast";
import { getWorkspaceConfig } from "../../config/workspaces";
import { runWorkspaceAction } from "../../services/workspace.service";
import { getWorkspaceDeliverables } from "../../services/scope.service";

const titleColor = { navy: "navy.800", red: "red.500" };

const outOfScopeText = (names) => `Out of scope – only used by ${names.join(", ")}, which is not in the project scope.`;
const READ_ONLY_TEXT = "Out of scope – this workspace is not in the project scope.";

const ApprovedActionsPanel = ({ workspaceId, title = "Approved Actions", onActionComplete, isReadOnly = false, ...rest }) => {
  const config = getWorkspaceConfig(workspaceId);
  const toast = useAppToast();
  const [pendingAction, setPendingAction] = useState(null); // waiting for confirm
  const [runningId, setRunningId] = useState(null); // service call in progress
  const [disabledActions, setDisabledActions] = useState(null); // { [actionId]: [deliverable names] }; null until loaded

  // Which actions the project scope disables (S2-14).
  useEffect(() => {
    let isCurrent = true;
    setDisabledActions(null);
    getWorkspaceDeliverables(workspaceId)
      .then((scope) => {
        if (!isCurrent) return;
        setDisabledActions(Object.fromEntries(scope.disabledActions.map((a) => [a.actionId, a.deliverables])));
      })
      // Without scope data nothing is disabled – the API still checks scope on run.
      .catch(() => isCurrent && setDisabledActions({}));
    return () => {
      isCurrent = false;
    };
  }, [workspaceId]);

  if (!config) return null;
  const theme = config.theme === "red" ? "red" : "navy";

  const runAction = async () => {
    const action = pendingAction;
    setPendingAction(null);
    setRunningId(action.id);
    try {
      const artifact = await runWorkspaceAction(workspaceId, action);
      toast.success(`'${action.label}' started – "${artifact.name}" added to Recent Artifacts.`);
      if (onActionComplete) onActionComplete(artifact, action);
    } catch (err) {
      toast.error(`Couldn't run '${action.label}'. Please try again.`);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <Box {...rest}>
      <Text
        as="h3"
        fontSize="sm"
        fontWeight="bold"
        letterSpacing="wider"
        textTransform="uppercase"
        color={titleColor[theme]}
        mb={3}
      >
        {title}
      </Text>

      <VStack as="ul" listStyleType="none" spacing={2} align="stretch" aria-label={title}>
        {config.actions.map((action) => {
          const usedOnlyBy = disabledActions?.[action.id];
          const disabledText = isReadOnly ? READ_ONLY_TEXT : usedOnlyBy && outOfScopeText(usedOnlyBy);
          const item = (
            <ActionListItem
              icon={action.icon}
              label={action.label}
              tone={theme}
              isDisabled={runningId !== null || Boolean(disabledText)}
              // Ignore clicks until the scope is known (avoids running a disabled action).
              onClick={() => disabledActions && !disabledText && setPendingAction(action)}
            />
          );
          return (
            <Box as="li" key={action.id}>
              {disabledText ? (
                <>
                  {/* The wrapper takes hover / keyboard focus – a disabled button gets neither. */}
                  <Tooltip label={disabledText} hasArrow placement="top">
                    <Box tabIndex={0} borderRadius="xl" _focusVisible={{ outline: "none", boxShadow: "focus" }}>
                      {item}
                    </Box>
                  </Tooltip>
                  <VisuallyHidden>{disabledText}</VisuallyHidden>
                </>
              ) : (
                item
              )}
            </Box>
          );
        })}
      </VStack>

      {/* Not shown read-only (S2-34): there every action is disabled. */}
      {!isReadOnly && (
        <Text textStyle="caption" mt={3}>
          Shared prerequisite actions remain available when needed by an in-scope deliverable.
        </Text>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={runAction}
        title={pendingAction ? `Run '${pendingAction.label}'?` : ""}
        message="The AI workflow will create a new artifact with status 'Generated' in this workspace."
        confirmLabel="Run"
      />
    </Box>
  );
};

export default ApprovedActionsPanel;
