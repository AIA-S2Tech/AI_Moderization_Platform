// ApprovedActionsPanel (T-15).
// "APPROVED ACTIONS" title in the workspace theme colour + one ActionListItem per
// action in config/workspaces.js. Click → ActionRunPanel (S2-64: pre-checks, project
// parameters, test / production run, effective instructions) → Run → Toast.
// The list comes only from config.
// Scope (S2-14): an action that only out-of-scope deliverables use is disabled, with a
// tooltip (naming them when known). Shared prerequisite actions stay available when an
// in-scope deliverable needs them; actions no deliverable uses are never restricted.
// Which actions are disabled comes from the workspace data (workspace.service, S2-18).
// Nothing is hidden, and existing artifacts are never affected.
//
// Props:
//   workspaceId      : workspace key, e.g. "legacyDiscovery"
//   isReadOnly       : the whole workspace is out of the project scope (S2-34) – every
//                      action is disabled
//   disabledActions  : { actionId: [deliverable names] } – actions the scope disables
//                      (getWorkspace().disabledActions). null = still loading: all
//                      disabled. Not given = nothing disabled.
//   title            : section title (default "Approved Actions")
//   onActionComplete : optional (artifact, action) => void – after a successful run,
//                      e.g. reload Recent Artifacts (artifact is null for a test run)
//   ...rest          : props for the outer box
//
// Example:
//   <ApprovedActionsPanel workspaceId="legacyDiscovery" onActionComplete={reload} />

import React, { useState } from "react";
import { Box, Text, Tooltip, VStack, VisuallyHidden } from "@chakra-ui/react";
import ActionListItem from "../common/ActionListItem";
import ActionRunPanel from "./ActionRunPanel";
import { getWorkspaceConfig } from "../../config/workspaces";

const titleColor = { navy: "navy.800", red: "red.500" };

const outOfScopeText = (names) =>
  names.length
    ? `Out of scope – only used by ${names.join(", ")}, which is not in the project scope.`
    : "Out of scope – no deliverable in the project scope uses this action.";
const READ_ONLY_TEXT = "Out of scope – this workspace is not in the project scope.";

const ApprovedActionsPanel = ({
  workspaceId,
  title = "Approved Actions",
  onActionComplete,
  isReadOnly = false,
  disabledActions = {},
  ...rest
}) => {
  const config = getWorkspaceConfig(workspaceId);
  const [pendingAction, setPendingAction] = useState(null); // run panel open for this action

  if (!config) return null;
  const theme = config.theme === "red" ? "red" : "navy";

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
              // Disabled until the scope is known (avoids running a disabled action).
              isDisabled={!disabledActions || Boolean(disabledText)}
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

      {/* Only enabled actions open it, so the action is in the project scope. */}
      <ActionRunPanel
        isOpen={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        workspaceId={workspaceId}
        action={pendingAction}
        scope={{ inScope: true }}
        // Also after a test run (artifact null), so the execution history shows it (S2-65).
        onRunComplete={(run, artifact) => onActionComplete && onActionComplete(artifact, pendingAction)}
      />
    </Box>
  );
};

export default ApprovedActionsPanel;
