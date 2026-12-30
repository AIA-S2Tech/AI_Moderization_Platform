// Shared TraceabilityPanel (S3-35, Artifact p2; Certified p2).
// Read-only card that shows where a version came from: the execution (run), the prompt
// version, the evidence (exact input manifest or baseline) and the parent version, plus the
// link "View execution and evidence records". Used on Artifact details, the review materials
// and the Certified viewer. A value that is not recorded shows "—"; it is never filled in.
//
// Props:
//   execution     : e.g. "RUN-014 (revision)"
//   prompt        : e.g. "controlled revision v0.1"
//   evidence      : e.g. "exact input manifest / baseline"
//   parent        : e.g. "AR-002 v1.0"
//   onViewRecords : optional () => void – shows the "View execution and evidence records" link
//   title         : card title (default "Traceability")
//   ...rest       : props for the outer SectionCard (w, h, mt, etc.)
//
// Example:
//   <TraceabilityPanel execution="RUN-014 (revision)" prompt="controlled revision v0.1"
//                      evidence="exact input manifest / baseline" parent="AR-002 v1.0"
//                      onViewRecords={() => navigate(recordsPath)} />

import React from "react";
import { Box, Link, Stack, Text } from "@chakra-ui/react";
import SectionCard from "./SectionCard";

const LINES = [
  { key: "execution", label: "Execution" },
  { key: "prompt", label: "Prompt" },
  { key: "evidence", label: "Evidence" },
  { key: "parent", label: "Parent" },
];

const TraceabilityPanel = ({ title = "Traceability", onViewRecords, ...rest }) => {
  const values = { execution: rest.execution, prompt: rest.prompt, evidence: rest.evidence, parent: rest.parent };
  const cardProps = { ...rest };
  LINES.forEach(({ key }) => delete cardProps[key]);

  return (
    <SectionCard title={title} {...cardProps}>
      <Stack as="dl" spacing={1} fontSize="sm">
        {LINES.map(({ key, label }) => (
          <Box key={key} overflowWrap="anywhere">
            <Text as="dt" display="inline" fontWeight="semibold" color="text.primary">
              {label}:
            </Text>{" "}
            <Text as="dd" display="inline" color="text.secondary">
              {values[key] || "—"}
            </Text>
          </Box>
        ))}
      </Stack>
      {onViewRecords && (
        <Link
          as="button"
          type="button"
          onClick={onViewRecords}
          display="inline-block"
          mt={4}
          fontSize="sm"
          fontWeight="semibold"
          color="navy.800"
          textAlign="left"
          _focusVisible={{ boxShadow: "focus", outline: "none" }}
        >
          View execution and evidence records
        </Link>
      )}
    </SectionCard>
  );
};

export default TraceabilityPanel;
