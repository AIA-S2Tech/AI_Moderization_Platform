import React, { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Flex, Heading, Stack, Text, useDisclosure } from "@chakra-ui/react";
import { FiPlus } from "react-icons/fi";
import RepositoryPanel from "../../components/repository/RepositoryPanel";
import UploadArtifactModal from "../../components/repository/UploadArtifactModal";
import Button from "../../components/common/Button";
import { ARTIFACT_LIBRARY_TEXT, ARTIFACT_REPOSITORY_CONFIG } from "../../config/artifacts";
import { artifactDetailsPath } from "../../config/routes";
import { getArtifactProjectId, listArtifacts } from "../../services/artifact.service";

// Artifact Repository – Screen 1 (S3-36, Artifact p1).
// One flat, searchable library of the project's work products: search by name or ID, filter
// by workspace, deliverable and status. Columns, filters and texts come from
// ARTIFACT_REPOSITORY_CONFIG (config/artifacts.js); the list from services/artifact.service.js.
// Layout as in the design: plain "Project artifacts" heading, Upload artifact as the main
// button, then the table (no coloured panel header, no folders). A row opens Screen 2,
// Artifact Details & History (S3-41).
const ArtifactRepositoryPage = () => {
  const upload = useDisclosure();
  // Changing it makes the panel load the list again (after an upload).
  const [refreshKey, setRefreshKey] = useState(0);
  const loadItems = useCallback(() => listArtifacts(), []);
  const navigate = useNavigate();

  return (
    <Stack spacing={4}>
      <Flex align="center" justify="space-between" gap={3} wrap="wrap">
        <Heading as="h1" size="lg" color="text.primary">
          {ARTIFACT_LIBRARY_TEXT.heading}
        </Heading>
        <Button leftIcon={<FiPlus />} onClick={upload.onOpen}>
          Upload artifact
        </Button>
      </Flex>

      <RepositoryPanel
        repository={ARTIFACT_REPOSITORY_CONFIG}
        loadItems={loadItems}
        showHeader={false}
        showTabs={false}
        selectable={false}
        footer={<Text textStyle="caption">{ARTIFACT_LIBRARY_TEXT.footer}</Text>}
        onRowClick={(row) => navigate(artifactDetailsPath(getArtifactProjectId(), row.displayId))}
        refreshKey={refreshKey}
      />

      <UploadArtifactModal
        isOpen={upload.isOpen}
        onClose={upload.onClose}
        onUploaded={() => setRefreshKey((n) => n + 1)}
      />
    </Stack>
  );
};

export default ArtifactRepositoryPage;
