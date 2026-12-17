// UI Kit demo – ChecklistPanel, ReasonDialog, HistoryTimeline (S3-13).

import React, { useState } from "react";
import { Box, Text, useDisclosure } from "@chakra-ui/react";
import Button from "../../../../components/common/Button";
import ChecklistPanel, { isChecklistComplete } from "../../../../components/common/ChecklistPanel";
import HistoryTimeline from "../../../../components/common/HistoryTimeline";
import ReasonDialog from "../../../../components/common/ReasonDialog";
import { INTAKE_CHECKLIST } from "../../../../config/evidence";
import { DemoSection, DemoRow } from "../DemoSection";

const HISTORY = [
  {
    id: 2,
    person: "Ravi Menon",
    date: "2026-12-02T11:00:00Z",
    decision: "Approved for Use",
    details: "Version 1.1\nExcluded: Configuration/test_extract.dat (Contains test data outside the project scope.)",
  },
  {
    id: 1,
    person: "Ravi Menon",
    date: "2026-11-21T09:15:00Z",
    decision: "On Hold",
    reason: "Provenance not documented yet – waiting for the client's confirmation of ownership and AI processing approval.",
    details: "Version 1.0",
  },
];

const ReviewComponentsDemo = () => {
  const [answers, setAnswers] = useState({ relevant: true });
  const [lastReason, setLastReason] = useState("");
  const dialog = useDisclosure();
  const isComplete = isChecklistComplete(INTAKE_CHECKLIST, answers);

  return (
    <DemoSection
      id="review-components"
      title="ChecklistPanel / ReasonDialog / HistoryTimeline"
      description="components/common – used by intake, review and certification screens. ChecklistPanel returns one answers object; ReasonDialog requires a reason before confirming; HistoryTimeline is a read-only list of decisions."
    >
      <DemoRow label={`ChecklistPanel – all required (complete: ${isComplete ? "yes" : "no"})`} display="block">
        <Box maxW="520px">
          <ChecklistPanel
            title="Intake checklist"
            items={INTAKE_CHECKLIST}
            value={answers}
            onChange={setAnswers}
            error={isComplete ? "" : "Tick every checklist item to approve for use."}
          />
        </Box>
      </DemoRow>

      <DemoRow label="ChecklistPanel – read-only, optional items (no *)" display="block">
        <Box maxW="520px">
          <ChecklistPanel
            items={[
              { key: "a", label: "Optional item ticked" },
              { key: "b", label: "Optional item not ticked" },
            ]}
            value={{ a: true }}
            isReadOnly
          />
        </Box>
      </DemoRow>

      <DemoRow label="ReasonDialog – confirm stays disabled until a reason is entered">
        <Button variant="outline" onClick={dialog.onOpen}>
          Reject…
        </Button>
        {lastReason && <Text fontSize="sm">Last reason: {lastReason}</Text>}
        <ReasonDialog
          isOpen={dialog.isOpen}
          onClose={dialog.onClose}
          onConfirm={(reason) => {
            setLastReason(reason);
            dialog.onClose();
          }}
          title="Reject: EV-004"
          message="Record the reason for the rejection."
          confirmLabel="Reject"
          isDanger
        />
      </DemoRow>

      <DemoRow label="HistoryTimeline – with entries / empty" display="block">
        <Box maxW="640px">
          <HistoryTimeline title="Approval history" items={HISTORY} />
          <HistoryTimeline title="Approval history" items={[]} mt={4} />
        </Box>
      </DemoRow>
    </DemoSection>
  );
};

export default ReviewComponentsDemo;
