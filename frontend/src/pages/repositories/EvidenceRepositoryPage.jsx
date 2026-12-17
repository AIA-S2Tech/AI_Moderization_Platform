import React, { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Flex, HStack, Heading, Stack, Text, useDisclosure } from "@chakra-ui/react";
import { FiPlus } from "react-icons/fi";
import RepositoryPanel from "../../components/repository/RepositoryPanel";
import UploadEvidenceModal from "../../components/repository/UploadEvidenceModal";
import Button from "../../components/common/Button";
import { EVIDENCE_REPOSITORY_CONFIG } from "../../config/evidence";
import { evidenceBaselinesPath, evidenceDetailsPath, evidenceReviewPath } from "../../config/routes";
import { getEvidenceProjectId, listEvidence } from "../../services/evidence.service";

// Evidence Repository – Screen 1 (S3-03, Evidence p1).
// One logical repository per project: search by name or ID, filter by category and
// intake status, select rows for review. Columns, filters and texts come from
// EVIDENCE_REPOSITORY_CONFIG (config/evidence.js); the list from services/evidence.service.js.
// Layout as in the design: plain "Project evidence" heading, Upload evidence as the main
// button, Evidence baselines next to it, then the table (no coloured panel header).
//
// Upload evidence opens Screen 2 (S3-06); a row opens Screen 3, Evidence Details (S3-08);
// Review selected items opens Screen 4, Intake review, for the selected rows (S3-14);
// Evidence baselines opens Screen 5 (S3-15).
const EvidenceRepositoryPage = () => {
  const [selectedIds, setSelectedIds] = useState([]);
  // Changing it makes the panel load the list again (after an upload).
  const [refreshKey, setRefreshKey] = useState(0);
  const upload = useDisclosure();
  const navigate = useNavigate();
  const projectId = getEvidenceProjectId();
  // Last loaded rows, so the selected ids can be turned into display IDs (EV-004) for the link.
  const rowsRef = useRef([]);
  const loadItems = useCallback(async () => {
    const rows = await listEvidence();
    rowsRef.current = rows;
    return rows;
  }, []);

  const reviewSelected = () => {
    const displayIds = rowsRef.current.filter((r) => selectedIds.includes(r.id)).map((r) => r.displayId);
    if (displayIds.length) navigate(evidenceReviewPath(projectId, displayIds));
  };

  const footer = (
    <Flex align="center" gap={4} wrap="wrap">
      <Button
        variant="outline"
        size="sm"
        isDisabled={selectedIds.length === 0}
        onClick={reviewSelected}
      >
        Review selected items
      </Button>
      <Text textStyle="caption">Select a row to open details, files and history.</Text>
    </Flex>
  );

  return (
    <Stack spacing={4}>
      <Flex align="center" justify="space-between" gap={3} wrap="wrap">
        <Heading as="h1" size="lg" color="text.primary">
          Project evidence
        </Heading>
        <HStack spacing={2}>
          <Button variant="outline" onClick={() => navigate(evidenceBaselinesPath(projectId))}>
            Evidence baselines
          </Button>
          <Button leftIcon={<FiPlus />} onClick={upload.onOpen}>
            Upload evidence
          </Button>
        </HStack>
      </Flex>

      <RepositoryPanel
        repository={EVIDENCE_REPOSITORY_CONFIG}
        loadItems={loadItems}
        showHeader={false}
        showTabs={false}
        footer={footer}
        onSelectionChange={setSelectedIds}
        onRowClick={(row) => navigate(evidenceDetailsPath(projectId, row.displayId))}
        refreshKey={refreshKey}
      />

      <UploadEvidenceModal
        isOpen={upload.isOpen}
        onClose={upload.onClose}
        onUploaded={() => setRefreshKey((n) => n + 1)}
      />
    </Stack>
  );
};

export default EvidenceRepositoryPage;
