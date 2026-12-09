// ProjectProgressCard (S2-11).
// "PROJECT PROGRESS" on the dashboard (Project Scope concept 3):
//   5 / 8
//   deliverables complete (62.5%)
//   [progress bar]
//   Out of scope excluded
// Completion counts in-scope deliverables only.
//
// Props:
//   progress  : scope.service getProjectProgress() result { completed, total, percent }
//   isLoading : skeleton instead of the numbers
//   ...rest   : props for the SectionCard
//
// Example:
//   <ProjectProgressCard progress={progress} isLoading={!progress} />

import React from "react";
import { Box, Skeleton, Stack, Text } from "@chakra-ui/react";
import SectionCard from "../common/SectionCard";

const ProjectProgressCard = ({ progress, isLoading = false, ...rest }) => {
  const { completed = 0, total = 0, percent = 0 } = progress || {};

  return (
    <SectionCard title="Project Progress" showDivider={false} bodyProps={{ pt: 0 }} {...rest}>
      {isLoading ? (
        <Stack spacing={3}>
          <Skeleton h="36px" w="40%" />
          <Skeleton h="8px" />
        </Stack>
      ) : (
        <>
          <Text fontSize="3xl" fontWeight="bold" color="text.primary" lineHeight="short">
            {completed} / {total}
          </Text>
          <Text fontSize="sm" color="text.secondary">
            deliverables complete ({percent}%)
          </Text>
          <Box
            role="progressbar"
            aria-label="Project progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${completed} of ${total} in-scope deliverables complete`}
            mt={3}
            h="8px"
            bg="bg.subtle"
            borderRadius="full"
            overflow="hidden"
          >
            <Box h="100%" w={`${percent}%`} bg="status.success.fg" borderRadius="full" />
          </Box>
          <Text textStyle="caption" mt={2}>
            Out of scope excluded
          </Text>
        </>
      )}
    </SectionCard>
  );
};

export default ProjectProgressCard;
