// My Review Assignments (S3-46, Artifact p4) – /my-review-assignments, from the user menu
// and Home Quick Access.
// The signed-in reviewer's artifact review assignments: artifact and version, due date and
// status (Assigned, In Progress, Submitted). Open ones first, earliest due date first.
// A row opens the review screen (Perform & Record Review, S3-50 – not built yet, so it says
// so for now).

import React, { useEffect, useState } from "react";
import { Flex, Heading, Stack, Text } from "@chakra-ui/react";
import { FiAlertCircle, FiClipboard } from "react-icons/fi";
import DataTable from "../../components/common/DataTable";
import DisplayIdChip from "../../components/common/DisplayIdChip";
import EmptyState from "../../components/common/EmptyState";
import SectionCard from "../../components/common/SectionCard";
import StatusBadge from "../../components/common/StatusBadge";
import { useAppToast } from "../../components/common/Toast";
import { MY_REVIEWS_TEXT } from "../../config/artifacts";
import { listMyReviewAssignments } from "../../services/artifact.service";
import { formatDate } from "../../utils/date";

const COLUMNS = [
  {
    key: "artifact",
    header: "Artifact",
    render: (row) => (
      <Flex align="center" gap={2} wrap="wrap">
        <DisplayIdChip id={row.displayId} size="sm" />
        <Text as="span">{row.artifactName}</Text>
      </Flex>
    ),
  },
  { key: "version", header: "Version", width: "100px" },
  { key: "dueDate", header: "Due date", width: "140px", render: (row) => formatDate(row.dueDate) },
  { key: "status", header: "Status", width: "140px", render: (row) => <StatusBadge status={row.status} size="sm" /> },
];

const MyReviewAssignmentsPage = () => {
  const toast = useAppToast();
  const [rows, setRows] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setError(null);
    listMyReviewAssignments()
      .then((data) => isCurrent && setRows(data))
      .catch((err) => isCurrent && setError(err))
      .finally(() => isCurrent && setIsLoading(false));
    return () => {
      isCurrent = false;
    };
  }, [reloadCount]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't load your review assignments"
        message={error.message}
        actionLabel="Try again"
        onAction={() => setReloadCount((n) => n + 1)}
      />
    );
  }

  return (
    <Stack spacing={5}>
      <Heading as="h1" size="lg" color="text.primary">
        {MY_REVIEWS_TEXT.heading}
      </Heading>
      <SectionCard bodyPadding={0}>
        <DataTable
          columns={COLUMNS}
          data={rows}
          isLoading={isLoading}
          ariaLabel={MY_REVIEWS_TEXT.heading}
          onRowClick={(row) =>
            toast.info(`The review screen for ${row.displayId} v${row.version} is not available yet.`)
          }
          emptyState={
            <EmptyState icon={FiClipboard} title={MY_REVIEWS_TEXT.emptyTitle} message={MY_REVIEWS_TEXT.emptyMessage} />
          }
        />
      </SectionCard>
    </Stack>
  );
};

export default MyReviewAssignmentsPage;
