import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Flex, HStack, Heading, Stack, Text, useDisclosure } from "@chakra-ui/react";
import { FiPlus } from "react-icons/fi";
import RepositoryPanel from "../../components/repository/RepositoryPanel";
import UploadEvidenceModal from "../../components/repository/UploadEvidenceModal";
import Button from "../../components/common/Button";
import { useAppToast } from "../../components/common/Toast";
import { EVIDENCE_REPOSITORY_CONFIG } from "../../config/evidence";
import { evidenceDetailsPath } from "../../config/routes";
import { getEvidenceProjectId, listEvidence } from "../../services/evidence.service";

// Evidence Repository – Screen 1 (S3-03, Evidence p1).
// One logical repository per project: search by name or ID, filter by category and
// intake status, select rows for review. Columns, filters and texts come from
// EVIDENCE_REPOSITORY_CONFIG (config/evidence.js); the list from services/evidence.service.js.
// Layout as in the design: plain "Project evidence" heading, Upload evidence as the main
// button, Evidence baselines next to it, then the table (no coloured panel header).
//
// Upload evidence opens Screen 2 (S3-06); a row opens Screen 3, Evidence Details (S3-08).
// Intake review (Screen 4, S3-14) and Baselines (Screen 5, S3-15) come next – until then
// those buttons say so.
const EvidenceRepositoryPage = () => {
  const [selectedIds, setSelectedIds] = useState([]);
  // Changing it makes the panel load the list again (after an upload).
  const [refreshKey, setRefreshKey] = useState(0);
  const upload = useDisclosure();
  const navigate = useNavigate();
  const toast = useAppToast();

  const notBuiltYet = (screen) => toast.info(`${screen} opens here once that screen is added.`);

  const footer = (
    <Flex align="center" gap={4} wrap="wrap">
      <Button
        variant="outline"
        size="sm"
        isDisabled={selectedIds.length === 0}
        onClick={() => notBuiltYet("Intake review")}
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
          <Button variant="outline" onClick={() => notBuiltYet("Evidence baselines")}>
            Evidence baselines
          </Button>
          <Button leftIcon={<FiPlus />} onClick={upload.onOpen}>
            Upload evidence
          </Button>
        </HStack>
      </Flex>

      <RepositoryPanel
        repository={EVIDENCE_REPOSITORY_CONFIG}
        loadItems={listEvidence}
        showHeader={false}
        showTabs={false}
        footer={footer}
        onSelectionChange={setSelectedIds}
        onRowClick={(row) => navigate(evidenceDetailsPath(getEvidenceProjectId(), row.displayId))}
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
