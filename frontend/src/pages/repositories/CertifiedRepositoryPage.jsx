import React, { useCallback } from "react";
import { Box, Heading, Stack, Text } from "@chakra-ui/react";
import RepositoryPanel from "../../components/repository/RepositoryPanel";
import { useAppToast } from "../../components/common/Toast";
import { CERTIFIED_LIBRARY_TEXT, CERTIFIED_REPOSITORY_CONFIG } from "../../config/certified";
import { listCertifiedDocuments } from "../../services/certified.service";

// Certified Knowledge Repository – library (S3-60, Certified p1).
// Read-only list of the current certified versions: Document name, Methodology area, Version,
// Status and Open, with search, an area filter and the count line. No upload and no approval
// here – a document appears once its exact version is certified in the Working Artifact
// Repository. Columns, filter and texts come from config/certified.js.
const CertifiedRepositoryPage = () => {
  const loadItems = useCallback(() => listCertifiedDocuments(), []);
  const toast = useAppToast();

  // The read-only Certified Document Viewer is the next screen (S3-67); until then Open says so.
  const openDocument = (row) =>
    toast.info(`The viewer for "${row.name}" version ${row.version} is not available yet.`);

  return (
    <Stack spacing={4}>
      <Box>
        <Heading as="h1" size="lg" color="text.primary">
          {CERTIFIED_LIBRARY_TEXT.heading}
        </Heading>
        <Text textStyle="pageSubtitle" mt={1}>
          {CERTIFIED_LIBRARY_TEXT.subtitle}
        </Text>
      </Box>

      <RepositoryPanel
        repository={CERTIFIED_REPOSITORY_CONFIG}
        loadItems={loadItems}
        showHeader={false}
        showTabs={false}
        selectable={false}
        footer={<Text textStyle="caption">{CERTIFIED_LIBRARY_TEXT.footer}</Text>}
        onRowClick={openDocument}
      />
    </Stack>
  );
};

export default CertifiedRepositoryPage;
