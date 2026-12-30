// Screen C: Project Prompt Assignments (S2-63) – Prompt Management concept, screen 3.
// Route: Project Settings › Prompt Assignments (/admin/settings/prompt-assignments).
//   Baseline line   – "Methodology v1.0 | Assignment baseline v1.0"
//   Table           – one row per in-scope approved action: the pinned prompt version,
//                     the default resolved at setup, a newer eligible version and the
//                     assignment status.
//   Banner          – "Execution blocked" when an action has no eligible prompt.
//   Change          – per row, opens "Authorize assignment change" (ChangeAssignmentDialog).
//   Row click       – opens that action's Approved Action Execution & History (Screen D) in
//                     the workspace of its deliverable (concept navigation: Screen 3 → 4).
// Data comes from services/prompt.service.js (mock data).

import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Flex, Stack, Text, Tooltip } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import SectionCard from "../../components/common/SectionCard";
import DataTable from "../../components/common/DataTable";
import Button from "../../components/common/Button";
import { useAppToast } from "../../components/common/Toast";
import { AssignmentStatus, VersionChip } from "../../components/prompts/PromptBadges";
import ChangeAssignmentDialog from "../../components/prompts/ChangeAssignmentDialog";
import { canManageAssignments } from "../../config/prompts";
import { getDeliverable } from "../../config/methodology";
import { actionHistoryPath } from "../../config/routes";
import { getProject } from "../../services/scope.service";
import {
  changePromptAssignment,
  getAssignmentVersionOptions,
  getProjectPromptAssignments,
} from "../../services/prompt.service";

const NONE = "None";

const COLUMNS = [
  { key: "deliverableName", header: "Deliverable" },
  { key: "actionLabel", header: "Approved action" },
  { key: "familyId", header: "Prompt ID" },
  {
    key: "assignedVersion",
    header: "Assigned",
    render: (row) => (row.assignedVersion ? <VersionChip version={row.assignedVersion} size="sm" /> : NONE),
  },
  { key: "defaultVersion", header: "Default at setup", render: (row) => row.defaultVersion || NONE },
  { key: "eligibleUpdate", header: "Eligible update", render: (row) => row.eligibleUpdate || NONE },
  { key: "status", header: "Status", render: (row) => <AssignmentStatus status={row.status} size="sm" /> },
];

// "Execution blocked" – shown while an action has no eligible prompt version.
const ExecutionBlockedBanner = () => (
  <Flex
    role="alert"
    gap={3}
    align="center"
    p={4}
    borderRadius="xl"
    border="1px solid"
    borderColor="status.danger.fg"
    bg="status.danger.bg"
  >
    <Box as={FiAlertCircle} color="status.danger.fg" boxSize="20px" flexShrink={0} aria-hidden="true" />
    <Text fontWeight="bold" color="status.danger.fg">
      Execution blocked
    </Text>
  </Flex>
);

// "Change" on a row. Disabled (with the reason) while the action has no Published
// version the project can use – nothing to change to yet.
const ChangeButton = ({ row, onClick }) => {
  const canChange = Boolean(row.assignedVersion || row.eligibleUpdate);
  const button = (
    <Button
      size="sm"
      variant="outline"
      onClick={() => onClick(row)}
      isDisabled={!canChange}
      aria-label={`Change assignment for ${row.actionLabel}`}
    >
      Change
    </Button>
  );
  if (canChange) return button;
  return (
    <Tooltip label="No published version is available to assign yet." hasArrow>
      {/* A disabled button gets no hover/focus events, so the tooltip sits on a wrapper. */}
      <Box as="span" display="inline-block" tabIndex={0}>
        {button}
      </Box>
    </Tooltip>
  );
};

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};

// Signed-in user's name – recorded as "Authorized by".
const getUserName = (user) =>
  `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim() || user?.email || "";

const PromptAssignmentsPage = () => {
  const toast = useAppToast();
  const navigate = useNavigate();
  const user = getStoredUser();
  // Only the project lead manages assignments; everyone else sees the table read-only.
  const canChange = canManageAssignments(user);
  const [projectId, setProjectId] = useState(null);
  const [data, setData] = useState(null); // { baseline, rows } – null until loaded
  const [editing, setEditing] = useState(null); // { row, options } while the dialog is open
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback((id) => getProjectPromptAssignments(id).then(setData), []);

  useEffect(() => {
    getProject().then((project) => {
      setProjectId(project.id);
      return load(project.id);
    });
  }, [load]);

  const openChange = (row) => {
    setEditing({ row, options: null });
    getAssignmentVersionOptions(projectId, row.actionId).then((options) =>
      setEditing((current) => (current?.row === row ? { row, options } : current))
    );
  };

  const confirmChange = async (change) => {
    setIsSaving(true);
    try {
      const updated = await changePromptAssignment(projectId, editing.row.actionId, change);
      toast.success(`${updated.actionLabel} now uses ${updated.familyId} ${updated.assignedVersion} – new assignment baseline created`);
      setEditing(null);
      await load(projectId);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const isBlocked = (data?.rows || []).some((row) => row.executionBlocked);

  // Screen D of the row's action, in the workspace of its deliverable (a common prompt such
  // as Revise System Overview opens the workspace of the deliverable it revises).
  const openActionHistory = (row) => {
    const path = actionHistoryPath(getDeliverable(row.deliverableId)?.capability, row.actionId);
    if (path) navigate(path);
  };

  return (
    <Stack spacing={6}>
      <PageHeader
        title="Project Prompt Assignments"
        subtitle="Pin authorized versions to the in-scope approved actions."
      />

      {isBlocked && <ExecutionBlockedBanner />}

      <SectionCard
        title="Prompt assignments"
        subtitle={
          data
            ? `Methodology ${data.baseline.methodologyVersion} | Assignment baseline ${data.baseline.version}`
            : undefined
        }
        bodyPadding={0}
      >
        <DataTable
          columns={COLUMNS}
          data={data?.rows || []}
          rowKey="actionId"
          rowActions={canChange ? (row) => <ChangeButton row={row} onClick={openChange} /> : undefined}
          onRowClick={openActionHistory}
          isLoading={!data}
          loadingRows={4}
          minWidth="860px"
          ariaLabel="Project prompt assignments"
        />
      </SectionCard>

      <Text fontSize="sm" color="text.secondary">
        New publications do not alter existing assignments; changes retain old/new versions, reason and authorization.
      </Text>

      {editing && (
        <ChangeAssignmentDialog
          row={editing.row}
          options={editing.options}
          authorizedBy={getUserName(user)}
          onClose={() => setEditing(null)}
          onConfirm={confirmChange}
          isSaving={isSaving}
        />
      )}
    </Stack>
  );
};

export default PromptAssignmentsPage;
