// CertifiedHistoryDialog (S3-73, Certified p2).
// Read-only history of one certified version, opened from the two links under the
// certification card of the Certified Document Viewer:
//   kind "review"   – review & certification history (HistoryTimeline)
//   kind "evidence" – evidence & execution history: where the version came from
//                     (TraceabilityPanel) and its execution history (HistoryTimeline)
// Nothing can be changed here (closed with the ✕ only). A value that is not recorded shows "—"; it is never filled in.
//
// Props:
//   isOpen, onClose : modal state
//   kind            : "review" | "evidence"
//   doc             : the certified document (getCertifiedDocument) – name, version
//
// e.g. <CertifiedHistoryDialog isOpen={dlg.isOpen} onClose={dlg.onClose} kind="review" doc={doc} />

import React, { useEffect, useState } from "react";
import { Flex, Spinner, Stack, Text } from "@chakra-ui/react";
import HistoryTimeline from "../common/HistoryTimeline";
import Modal from "../common/Modal";
import TraceabilityPanel from "../common/TraceabilityPanel";
import { CERTIFIED_HISTORY_KIND, CERTIFIED_VIEWER_TEXT } from "../../config/certified";
import { getCertificationHistory, getEvidenceExecutionHistory } from "../../services/certified.service";

const TEXT = CERTIFIED_VIEWER_TEXT;

const CertifiedHistoryDialog = ({ isOpen, onClose, kind, doc }) => {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(null);
  const isReview = kind === CERTIFIED_HISTORY_KIND.REVIEW;

  // Loaded fresh every time the dialog opens.
  useEffect(() => {
    if (!isOpen || !doc) return undefined;
    let active = true;
    setHistory(null);
    setError(null);
    (isReview ? getCertificationHistory(doc) : getEvidenceExecutionHistory(doc))
      .then((result) => active && setHistory(result))
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [isOpen, doc, isReview]);

  if (!doc) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isReview ? TEXT.reviewHistoryTitle : TEXT.evidenceHistoryTitle}
      size="2xl"
      scrollBehavior="inside"
    >
      <Text textStyle="caption" mb={4}>
        {doc.name} | Version {doc.version}
      </Text>

      {!history && !error && (
        <Flex align="center" gap={2} py={6} role="status">
          <Spinner size="sm" color="brand.primary" />
          <Text fontSize="sm">Loading history…</Text>
        </Flex>
      )}

      {error && (
        <Text fontSize="sm" color="text.alert" role="alert">
          Couldn't load the history. {error.message}
        </Text>
      )}

      {history && isReview && <HistoryTimeline items={history.items} />}

      {history && !isReview && (
        <Stack spacing={5}>
          <TraceabilityPanel {...history.traceability} />
          <HistoryTimeline items={history.items} title={TEXT.executionHistoryTitle} />
        </Stack>
      )}
    </Modal>
  );
};

export default CertifiedHistoryDialog;
