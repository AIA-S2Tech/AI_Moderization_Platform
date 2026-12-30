// Shared HistoryTimeline (S3-13).
// Read-only list of decisions, newest first: who, when, the decision (as a coloured
// badge) and the reason. Used for intake, review and certification history.
//
// Props:
//   items     : [{ id, person, date, decision, reason?, details?, action? }]
//               decision : status text shown as a badge, e.g. "Approved for Use", "On Hold"
//               details  : optional extra line(s), e.g. "Version 1.1 · Excluded: x.dat (test data)"
//               action   : optional element at the right, e.g. a "View" button
//   title     : optional heading
//   emptyText : shown when there is nothing yet (default "No history yet.")
//
// e.g. <HistoryTimeline title="Approval history"
//        items={[{ id: 1, person: "Ravi Menon", date: "2026-12-02T11:00:00Z",
//                  decision: "Approved for Use", details: "Version 1.1" }]} />

import React from "react";
import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import StatusBadge from "./StatusBadge";
import { formatDateTime } from "../../utils/date";

const HistoryTimeline = ({ items = [], title, emptyText = "No history yet.", ...rest }) => (
  <Box {...rest}>
    {title && (
      <Text fontSize="md" fontWeight="bold" color="text.primary" mb={3}>
        {title}
      </Text>
    )}
    {items.length === 0 ? (
      <Text fontSize="sm" color="text.muted">
        {emptyText}
      </Text>
    ) : (
      <Stack as="ol" listStyleType="none" spacing={0} aria-label={title || "History"}>
        {items.map((item, index) => (
          <Flex as="li" key={item.id ?? index} gap={3}>
            {/* dot + line */}
            <Flex direction="column" align="center" pt="6px">
              <Box w="10px" h="10px" borderRadius="full" bg="navy.700" flexShrink={0} />
              {index < items.length - 1 && <Box w="2px" flex="1" bg="border.default" mt={1} />}
            </Flex>
            <Box flex="1" pb={4} minW={0}>
              <Flex align="center" gap={2} wrap="wrap">
                <StatusBadge status={item.decision} size="sm" />
                <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                  {item.person || "—"}
                </Text>
                <Text fontSize="xs" color="text.muted">
                  {formatDateTime(item.date)}
                </Text>
                {item.action && <Box ml="auto">{item.action}</Box>}
              </Flex>
              {item.reason && (
                <Text fontSize="sm" color="text.secondary" mt={1} whiteSpace="pre-wrap">
                  <Text as="span" fontWeight="bold" color="text.primary">
                    Reason:
                  </Text>{" "}
                  {item.reason}
                </Text>
              )}
              {item.details && (
                <Text fontSize="xs" color="text.secondary" mt={1} whiteSpace="pre-wrap">
                  {item.details}
                </Text>
              )}
            </Box>
          </Flex>
        ))}
      </Stack>
    )}
  </Box>
);

export default HistoryTimeline;
