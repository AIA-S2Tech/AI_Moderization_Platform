// ChangeAssignmentDialog (S2-63) – "Authorize assignment change" on Project Prompt
// Assignments. Pins a different Published version to one approved action and records
// the old / new version, reason, authorization and effective date. Going back to an
// older version is allowed and is recorded as a new change.
// A version restricted to another project is listed but disabled, with the reason
// in a tooltip. Mount it only while open, so the form starts fresh.
//
// Props:
//   row       : the assignment row ({ actionLabel, familyId, assignedVersion, … })
//   authorizedBy : signed-in project lead's name – recorded as the authorization (read-only)
//   options   : from getAssignmentVersionOptions – [{ id, version, summary, applicability,
//               isCurrent, isAssignable, blockedReason }]; null while loading
//   onClose   : () => void
//   onConfirm : (change) => void – { versionId, reason, authorizedBy, effectiveDate }
//   isSaving  : loading state

import React, { useState } from "react";
import {
  Box,
  Flex,
  Radio,
  RadioGroup,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from "@chakra-ui/react";
import { FiAlertTriangle } from "react-icons/fi";
import Button from "../common/Button";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import TextInput from "../common/TextInput";
import { ApplicabilityTag } from "./PromptBadges";
import { PROMPT_APPLICABILITY } from "../../config/prompts";
import { todayDate } from "../../utils/date";

const REQUIRED = {
  versionId: "Select the new version",
  reason: "Enter the change reason",
  effectiveDate: "Select the effective date",
};

// One version in the list. Disabled versions get a tooltip with the reason.
const VersionOption = ({ option }) => {
  const isDisabled = option.isCurrent || !option.isAssignable;
  const reason = option.isCurrent ? "Currently assigned" : option.blockedReason;

  const radio = (
    <Box
      p={3}
      border="1px solid"
      borderColor="border.default"
      borderRadius="md"
      bg={isDisabled ? "bg.subtle" : "bg.surface"}
      opacity={isDisabled ? 0.7 : 1}
    >
      <Radio value={option.id} isDisabled={isDisabled} aria-describedby={reason ? `${option.id}-reason` : undefined}>
        <Flex gap={2} align="center" wrap="wrap">
          <Text as="span" fontWeight="semibold" color="text.primary">
            {option.version}
          </Text>
          {option.applicability === PROMPT_APPLICABILITY.PROJECT_RESTRICTED && (
            <ApplicabilityTag applicability={option.applicability} size="sm" />
          )}
          {option.isCurrent && (
            <Text as="span" fontSize="sm" color="text.secondary">
              (current)
            </Text>
          )}
        </Flex>
        {option.summary && (
          <Text fontSize="sm" color="text.secondary">
            {option.summary}
          </Text>
        )}
        {reason && (
          // Same text as the tooltip, for screen readers and touch screens.
          <Text id={`${option.id}-reason`} srOnly>
            {reason}
          </Text>
        )}
      </Radio>
    </Box>
  );

  return reason ? (
    <Tooltip label={reason} placement="top-start" hasArrow>
      {radio}
    </Tooltip>
  ) : (
    radio
  );
};

const ChangeAssignmentDialog = ({ row, options, authorizedBy, onClose, onConfirm, isSaving = false }) => {
  const [form, setForm] = useState({ versionId: "", reason: "", effectiveDate: todayDate() });
  const [errors, setErrors] = useState({});

  const change = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const confirm = () => {
    const missing = Object.keys(REQUIRED).filter((key) => !form[key].trim());
    if (missing.length) {
      setErrors(Object.fromEntries(missing.map((key) => [key, REQUIRED[key]])));
      return;
    }
    onConfirm({ ...form, reason: form.reason.trim(), authorizedBy });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title="Authorize assignment change"
      footer={
        <>
          <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={confirm} isLoading={isSaving} loadingText="Authorizing…" isDisabled={!options}>
            Authorize assignment change
          </Button>
        </>
      }
    >
      <Stack spacing={4}>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <TextInput label="Approved action" value={row.actionLabel} isReadOnly />
          <TextInput label="Current version" value={`${row.familyId} ${row.assignedVersion || "None"}`} isReadOnly />
        </SimpleGrid>

        <FormField label="New version" isRequired error={errors.versionId}>
          {options ? (
            <RadioGroup
              aria-label="New version"
              value={form.versionId}
              onChange={(value) => change("versionId", value)}
            >
              <Stack spacing={2}>
                {options.map((option) => (
                  <VersionOption key={option.id} option={option} />
                ))}
              </Stack>
            </RadioGroup>
          ) : (
            <Stack spacing={2}>
              <Skeleton h="56px" borderRadius="md" />
              <Skeleton h="56px" borderRadius="md" />
            </Stack>
          )}
        </FormField>

        <FormField label="Change reason" isRequired error={errors.reason}>
          <Textarea
            value={form.reason}
            onChange={(e) => change("reason", e.target.value)}
            placeholder="e.g. Adopt reviewed improvement for this engagement."
            rows={3}
            {...FIELD_STYLES}
          />
        </FormField>

        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <TextInput label="Authorized by" value={authorizedBy} isReadOnly helpText="You, as project lead" />
          <TextInput
            label="Effective date"
            isRequired
            type="date"
            value={form.effectiveDate}
            onChange={(e) => change("effectiveDate", e.target.value)}
            error={errors.effectiveDate}
          />
        </SimpleGrid>

        {/* Requirement only: the flags themselves are created by the backend (PM-BE-3). */}
        {row.assignedVersion && (
          <Flex
            gap={2}
            align="flex-start"
            p={3}
            borderRadius="md"
            border="1px solid"
            borderColor="status.warning.border"
            bg="status.warning.bg"
          >
            <Box as={FiAlertTriangle} color="status.warning.fg" boxSize="16px" mt="2px" flexShrink={0} aria-hidden="true" />
            <Text fontSize="sm" color="text.primary">
              Artifacts generated with {row.familyId} {row.assignedVersion} will be flagged for review.
            </Text>
          </Flex>
        )}

        <Text fontSize="sm" color="text.secondary">
          Authorizing creates a new assignment baseline; the old and new versions, reason and authorization are kept.
          Going back to an earlier version is recorded as a new change.
        </Text>
      </Stack>
    </Modal>
  );
};

export default ChangeAssignmentDialog;
