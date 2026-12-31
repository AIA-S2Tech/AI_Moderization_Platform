import React, { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Heading, Stack, Text } from "@chakra-ui/react";
import RepositoryPanel from "../../components/repository/RepositoryPanel";
import { CERTIFIED_LIBRARY_TEXT, CERTIFIED_REPOSITORY_CONFIG } from "../../config/certified";
import { certifiedDocumentPath } from "../../config/routes";
import { getCertifiedProjectId, listCertifiedDocuments } from "../../services/certified.service";

// Certified Knowledge Repository – library (S3-60, Certified p1).
// Read-only list of the current certified versions: Document name, Methodology area, Version,
// Status and Open, with search, an area filter and the count line. No upload and no approval
// here – a document appears once its exact version is certified in the Working Artifact
// Repository. Columns, filter and texts come from config/certified.js. A row opens the
// read-only Certified Document Viewer (S3-67).
const CertifiedRepositoryPage = () => {
  const loadItems = useCallback(() => listCertifiedDocuments(), []);
  const navigate = useNavigate();

  const openDocument = (row) => navigate(certifiedDocumentPath(getCertifiedProjectId(), row.id));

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
