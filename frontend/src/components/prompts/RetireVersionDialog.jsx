// RetireVersionDialog (S2-62) – retire a Published version. Every project assignment
// that uses it must be resolved first: move it to another version, or block the action.
// Mount it only while open, so the form starts fresh.
//
// Props:
//   version     : the Published version
//   assignments : from prompt.service getAffectedAssignments()
//   projects    : [{ id, name }] for the project names
//   onClose     : () => void
//   onRetire    : (details) => void – { reason, authorizedBy, effectiveDate, resolutions }
//   isSaving    : loading state

import React, { useState } from "react";
import { Box, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import Button from "../common/Button";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import Select from "../common/Select";
import TextInput from "../common/TextInput";
import { RETIRE_BLOCK_ACTION } from "../../config/prompts";
import { todayDate } from "../../utils/date";

const keyOf = (a) => `${a.projectId}:${a.actionId}`;

const RetireVersionDialog = ({ version, assignments = [], projects = [], onClose, onRetire, isSaving = false }) => {
  const [reason, setReason] = useState("");
  const [authorizedBy, setAuthorizedBy] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayDate());
  const [choices, setChoices] = useState({}); // "projectId:actionId" → version id or RETIRE_BLOCK_ACTION
  const [showErrors, setShowErrors] = useState(false);
  const hasAssignments = assignments.length > 0;

  const isComplete =
    reason.trim() &&
    (!hasAssignments || (authorizedBy.trim() && effectiveDate && assignments.every((a) => choices[keyOf(a)])));

  const retire = () => {
    if (!isComplete) {
      setShowErrors(true);
      return;
    }
    onRetire({
      reason: reason.trim(),
      authorizedBy: authorizedBy.trim(),
      effectiveDate,
      resolutions: assignments.map((a) => ({
        projectId: a.projectId,
        actionId: a.actionId,
        choice: choices[keyOf(a)],
      })),
    });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={`Retire ${version.version}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={retire} isLoading={isSaving} loadingText="Retiring…">
            Retire
          </Button>
        </>
      }
    >
      <Stack spacing={4}>
        <Text>A retired version can no longer be assigned. Its history is kept.</Text>
        <FormField label="Reason" isRequired error={showErrors && !reason.trim() ? "Enter the reason" : ""}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} {...FIELD_STYLES} />
        </FormField>

        <Text fontWeight="bold" color="text.primary">
          Affected active assignments ({assignments.length})
        </Text>
        {!hasAssignments && <Text>No project uses this version.</Text>}
        {assignments.map((a) => (
          <Box key={keyOf(a)} p={3} border="1px solid" borderColor="border.default" borderRadius="md">
            <Text color="text.primary" fontWeight="semibold">
              {a.actionLabel}
            </Text>
            <Text fontSize="xs" mb={2}>
              {projects.find((p) => p.id === a.projectId)?.name || `Project ${a.projectId}`} | {a.deliverableName}
            </Text>
            <Select
              label="Resolve by"
              isRequired
              size="sm"
              placeholder="Select what happens to this assignment"
              options={[
                ...a.eligibleVersions.map((v) => ({ value: v.id, label: `Move to ${v.version}` })),
                { value: RETIRE_BLOCK_ACTION, label: "Leave without a prompt (execution blocked)" },
              ]}
              value={choices[keyOf(a)] || ""}
              onChange={(choice) => setChoices((c) => ({ ...c, [keyOf(a)]: choice }))}
              error={showErrors && !choices[keyOf(a)] ? "Resolve this assignment" : ""}
            />
          </Box>
        ))}

        {hasAssignments && (
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <TextInput
              label="Authorized by"
              isRequired
              value={authorizedBy}
              onChange={(e) => setAuthorizedBy(e.target.value)}
              error={showErrors && !authorizedBy.trim() ? "Enter who authorized the change" : ""}
            />
            <TextInput
              label="Effective date"
              isRequired
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              error={showErrors && !effectiveDate ? "Select the effective date" : ""}
            />
          </SimpleGrid>
        )}
      </Stack>
    </Modal>
  );
};

export default RetireVersionDialog;
