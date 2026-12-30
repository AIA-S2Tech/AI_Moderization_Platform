// DependencyCheckPanel (S2-10).
// "Dependency check" on the Project Scope & Configuration screen (concept 2): lists
// the prerequisites the selected deliverables need but that are not selected.
//   Required    – red; blocks activation until the prerequisite is added (S2-12)
//   Recommended – amber; a warning only, never blocks
//   Covered     – an existing validated / certified artifact already satisfies it
// One row per prerequisite (with every deliverable that needs it), required first.
//
// Props:
//   missing           : [{ deliverableId, prerequisiteId, required }] – from
//                       services/scope.service.js checkScopeDependencies()
//   satisfied         : same shape – prerequisites covered by existing artifacts
//   hasSelection      : false when no deliverable is selected (nothing to check)
//   isLoading         : first check still running
//   onAddPrerequisite : optional (deliverableId) => void – shows an "Add to scope" button
//   ...rest           : props for the Card
//
// Example:
//   <DependencyCheckPanel missing={deps.missing} satisfied={deps.satisfied}
//                         onAddPrerequisite={(id) => setSelected([...selected, id])} />

import React from "react";
import { Box, Flex, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FiAlertCircle, FiAlertTriangle, FiCheckCircle, FiPlus } from "react-icons/fi";
import Card from "../common/Card";
import Button from "../common/Button";
import StatusBadge from "../common/StatusBadge";
import { getDeliverable } from "../../config/methodology";

const nameOf = (id) => getDeliverable(id)?.name || id;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const listNames = (ids) => ids.map(nameOf).join(", ");

// [{ prerequisiteId, required, neededBy: [deliverableId] }], required first.
const groupByPrerequisite = (items = []) => {
  const groups = new Map();
  items.forEach(({ deliverableId, prerequisiteId, required }) => {
    const group = groups.get(prerequisiteId) || { prerequisiteId, required: false, neededBy: [] };
    group.required = group.required || required;
    if (!group.neededBy.includes(deliverableId)) group.neededBy.push(deliverableId);
    groups.set(prerequisiteId, group);
  });
  return [...groups.values()].sort((a, b) => Number(b.required) - Number(a.required));
};

const getSummary = (missing, hasSelection) => {
  const required = missing.filter((m) => m.required).length;
  if (!hasSelection) {
    return { icon: FiCheckCircle, color: "text.muted", text: "Select deliverables to check their prerequisites." };
  }
  if (required) {
    return {
      icon: FiAlertCircle,
      color: "status.danger.fg",
      text: `${plural(required, "required input")} missing – add before activation.`,
    };
  }
  if (missing.length) {
    return {
      icon: FiAlertTriangle,
      color: "status.warning.fg",
      text: `${plural(missing.length, "recommended input")} missing – activation is not blocked.`,
    };
  }
  return { icon: FiCheckCircle, color: "status.success.fg", text: "All required inputs are covered." };
};

const PrerequisiteRow = ({ name, badge, detail, action }) => (
  <Flex
    as="li"
    gap={3}
    py={3}
    align={{ base: "flex-start", sm: "center" }}
    justify="space-between"
    direction={{ base: "column", sm: "row" }}
    borderTop="1px solid"
    borderColor="border.default"
  >
    <Box minW={0}>
      <Flex align="center" gap={2} wrap="wrap">
        <Text fontSize="sm" fontWeight="semibold" color="text.primary">
          {name}
        </Text>
        {badge}
      </Flex>
      <Text textStyle="caption" mt={0.5}>
        {detail}
      </Text>
    </Box>
    {action}
  </Flex>
);

const DependencyCheckPanel = ({
  missing = [],
  satisfied = [],
  hasSelection = true,
  isLoading = false,
  onAddPrerequisite,
  ...rest
}) => {
  const missingRows = hasSelection ? groupByPrerequisite(missing) : [];
  const satisfiedRows = hasSelection ? groupByPrerequisite(satisfied) : [];
  const summary = getSummary(missingRows, hasSelection);

  return (
    <Card as="section" aria-labelledby="dependency-check-title" {...rest}>
      <Flex justify="space-between" align="flex-start" gap={3} wrap="wrap">
        <Box>
          <Text id="dependency-check-title" as="h2" fontSize="md" fontWeight="semibold" color="text.primary">
            Dependency check
          </Text>
          <Text textStyle="body" color="text.secondary" mt={1}>
            Review required inputs before activation. Existing validated artifacts may satisfy prerequisites.
          </Text>
        </Box>
        {!isLoading && (
          <Flex align="center" gap={2} color={summary.color} role="status" aria-live="polite">
            <Icon as={summary.icon} boxSize={4} aria-hidden="true" />
            <Text fontSize="sm" fontWeight="semibold">
              {summary.text}
            </Text>
          </Flex>
        )}
      </Flex>

      {isLoading ? (
        <Stack mt={4} spacing={3}>
          <Skeleton h="20px" w="70%" />
          <Skeleton h="20px" w="50%" />
        </Stack>
      ) : (
        (missingRows.length > 0 || satisfiedRows.length > 0) && (
          <Box as="ul" listStyleType="none" m={0} mt={4}>
            {missingRows.map(({ prerequisiteId, required, neededBy }) => (
              <PrerequisiteRow
                key={prerequisiteId}
                name={nameOf(prerequisiteId)}
                badge={<StatusBadge status={required ? "Required" : "Recommended"} size="sm" />}
                detail={`Not in scope – needed by ${listNames(neededBy)}`}
                action={
                  onAddPrerequisite && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<FiPlus />}
                      flexShrink={0}
                      onClick={() => onAddPrerequisite(prerequisiteId)}
                      aria-label={`Add ${nameOf(prerequisiteId)} to scope`}
                    >
                      Add to scope
                    </Button>
                  )
                }
              />
            ))}
            {satisfiedRows.map(({ prerequisiteId, neededBy }) => (
              <PrerequisiteRow
                key={`covered-${prerequisiteId}`}
                name={nameOf(prerequisiteId)}
                badge={<StatusBadge status="Validated" size="sm" />}
                detail={`Covered by an existing validated artifact – needed by ${listNames(neededBy)}`}
              />
            ))}
          </Box>
        )
      )}
    </Card>
  );
};

export default DependencyCheckPanel;
