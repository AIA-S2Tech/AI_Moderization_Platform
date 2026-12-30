// VersionHistoryList (S2-58) – versions of one prompt family, newest first.
// Each row: version chip (+ Default marker), lifecycle badge and a one-line summary.
// The selected version shows its record below the list: change rationale,
// review / validation, then parent, author, date, approver and effective date.
// Clicking a version calls onSelect – the page opens a Published or Retired version
// read-only (only a Draft is editable). Reused on Screen B and in run details.
//
// Props:
//   versions         : from prompt.service getPromptFamily().versions (newest first)
//   selectedId       : id of the version shown in the editor
//   defaultVersionId : the family's compatible default (gets the "Default" marker)
//   onSelect         : (version) => void – omit for a read-only list (run details)
//   title            : card title (default "Version history")
//   showDetails      : show the selected version's prompt record under the list (default
//                      true); false for other version lists, e.g. evidence versions (S3-08)
//
// e.g. <VersionHistoryList versions={family.versions} selectedId={version.id}
//        defaultVersionId={family.defaultVersionId} onSelect={setVersion} />

import React from "react";
import { Box, Flex, Link, Stack, Text } from "@chakra-ui/react";
import SectionCard from "../common/SectionCard";
import { ApplicabilityTag, LifecycleStatus, VersionChip } from "./PromptBadges";
import { formatDateMedium } from "../../utils/date";

const RESTRICTED = "Project-restricted";

const Detail = ({ label, children }) => (
  <Box>
    <Text fontSize="xs" fontWeight="bold" color="text.primary">
      {label}
    </Text>
    <Text fontSize="xs" color="text.secondary" whiteSpace="pre-wrap">
      {children || "—"}
    </Text>
  </Box>
);

// Bold label inside a detail line, e.g. "Parent: v0.2".
const Label = ({ children }) => (
  <Text as="span" fontWeight="bold" color="text.primary">
    {children}
  </Text>
);

const VersionHistoryList = ({
  versions = [],
  selectedId,
  defaultVersionId,
  onSelect,
  title = "Version history",
  showDetails = true,
  ...rest
}) => {
  const selected = versions.find((v) => v.id === selectedId) || versions[0];
  const versionLabel = (id) => versions.find((v) => v.id === id)?.version;

  return (
    <SectionCard title={title} {...rest}>
      {versions.length === 0 ? (
        <Text fontSize="sm" color="text.muted">
          No versions yet.
        </Text>
      ) : (
        <>
          <Stack as="ul" listStyleType="none" spacing={1} aria-label={title}>
            {versions.map((v) => {
              const isSelected = v.id === selected?.id;
              return (
                <Box as="li" key={v.id}>
                  <Box
                    as={onSelect ? "button" : "div"}
                    type={onSelect ? "button" : undefined}
                    onClick={onSelect ? () => onSelect(v) : undefined}
                    aria-current={isSelected ? "true" : undefined}
                    w="100%"
                    textAlign="left"
                    px={3}
                    py={2}
                    borderRadius="md"
                    borderLeft="3px solid"
                    borderLeftColor={isSelected ? "navy.800" : "transparent"}
                    bg={isSelected ? "bg.navTint" : "transparent"}
                    _hover={onSelect ? { bg: "bg.subtle" } : undefined}
                    _focusVisible={{ boxShadow: "focus", outline: "none" }}
                  >
                    <Flex align="center" gap={2} wrap="wrap">
                      <VersionChip version={v.version} isDefault={v.id === defaultVersionId} size="sm" />
                      <LifecycleStatus status={v.status} size="sm" />
                      {v.applicability === RESTRICTED && <ApplicabilityTag applicability={v.applicability} size="sm" />}
                    </Flex>
                    {v.summary && (
                      <Text fontSize="xs" color="text.secondary" mt={1}>
                        {v.summary}
                      </Text>
                    )}
                  </Box>
                </Box>
              );
            })}
          </Stack>

          {showDetails && selected && (
            <Stack spacing={2} mt={4} pt={4} borderTop="1px solid" borderColor="border.default">
              <Text fontSize="sm" fontWeight="bold" color="text.primary">
                Change rationale / review – {selected.version}
              </Text>
              <Detail label="Change rationale">{selected.changeRationale}</Detail>
              <Detail label="Review / validation">
                {(selected.reviewNotes || selected.validationEvidenceUrl) && (
                  <>
                    {selected.reviewNotes}
                    {selected.validationEvidenceUrl && (
                      <>
                        {selected.reviewNotes ? " " : ""}
                        <Link href={selected.validationEvidenceUrl} isExternal color="navy.700" textDecoration="underline">
                          Validation evidence
                        </Link>
                      </>
                    )}
                  </>
                )}
              </Detail>
              <Text fontSize="xs" color="text.secondary">
                <Label>Parent:</Label> {versionLabel(selected.parentVersionId) || "None"} · <Label>Author:</Label>{" "}
                {[selected.author, formatDateMedium(selected.createdAt, "")].filter(Boolean).join(", ") || "—"}
              </Text>
              <Text fontSize="xs" color="text.secondary">
                <Label>Approver:</Label> {selected.approver || "Pending"} · <Label>Effective:</Label>{" "}
                {formatDateMedium(selected.effectiveDate, "Pending")}
              </Text>
            </Stack>
          )}
        </>
      )}
    </SectionCard>
  );
};

export default VersionHistoryList;
