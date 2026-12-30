// EscalationBanner (S3-41, S3-42; Artifact p5).
// Shown on an Escalated artifact: the work is blocked pending resolution and cannot be
// accepted or certified.
//
// Props:
//   ...rest : props for the outer box (mt, mb, etc.)
//
// e.g. <EscalationBanner />

import React from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { FiAlertOctagon } from "react-icons/fi";
import { ARTIFACT_DETAILS_TEXT } from "../../config/artifacts";

const EscalationBanner = (props) => (
  <Flex
    role="alert"
    gap={3}
    align="flex-start"
    p={4}
    borderRadius="md"
    border="1px solid"
    bg="status.danger.bg"
    borderColor="status.danger.border"
    {...props}
  >
    <Icon as={FiAlertOctagon} boxSize="20px" mt="1px" color="status.danger.fg" aria-hidden="true" />
    <Box>
      <Text fontWeight="bold" color="status.danger.fg">
        {ARTIFACT_DETAILS_TEXT.escalatedTitle}
      </Text>
      <Text fontSize="sm" color="text.primary">
        {ARTIFACT_DETAILS_TEXT.escalatedMessage}
      </Text>
    </Box>
  </Flex>
);

export default EscalationBanner;
