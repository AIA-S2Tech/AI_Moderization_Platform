// Screen C: Project Prompt Assignments (S2-63) – Prompt Management concept, screen 3.
// Route: Project Settings › Prompt Assignments (/admin/settings/prompt-assignments).
//   Baseline line   – "Methodology v1.0 | Assignment baseline v1.0"
//   Table           – one row per in-scope approved action: the pinned prompt version,
//                     the default resolved at setup, a newer eligible version and the
//                     assignment status.
//   Banner          – "Execution blocked" when an action has no eligible prompt.
// Data comes from services/prompt.service.js (mock data).

import React, { useEffect, useState } from "react";
import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import SectionCard from "../../components/common/SectionCard";
import DataTable from "../../components/common/DataTable";
import { AssignmentStatus, VersionChip } from "../../components/prompts/PromptBadges";
import { getProject } from "../../services/scope.service";
import { getProjectPromptAssignments } from "../../services/prompt.service";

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

const PromptAssignmentsPage = () => {
  const [data, setData] = useState(null); // { baseline, rows } – null until loaded

  useEffect(() => {
    getProject()
      .then((project) => getProjectPromptAssignments(project.id))
      .then(setData);
  }, []);

  const isBlocked = (data?.rows || []).some((row) => row.executionBlocked);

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
          isLoading={!data}
          loadingRows={4}
          minWidth="860px"
          ariaLabel="Project prompt assignments"
        />
      </SectionCard>

      <Text fontSize="sm" color="text.secondary">
        New publications do not alter existing assignments; changes retain old/new versions, reason and authorization.
      </Text>
    </Stack>
  );
};

export default PromptAssignmentsPage;
