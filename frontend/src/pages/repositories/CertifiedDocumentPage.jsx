import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Flex, Grid, HStack, Heading, Skeleton, Stack, Text, Tooltip } from "@chakra-ui/react";
import { FiAlertCircle, FiDownload } from "react-icons/fi";
import Button from "../../components/common/Button";
import DocumentPreviewPane from "../../components/common/DocumentPreviewPane";
import EmptyState from "../../components/common/EmptyState";
import SectionCard from "../../components/common/SectionCard";
import CertifiedHistoryDialog from "../../components/repository/CertifiedHistoryDialog";
import { CERTIFIED_HISTORY_KIND, CERTIFIED_VIEWER_TEXT, NOT_REUSABLE_STATUSES } from "../../config/certified";
import { REPOSITORY_KEYS } from "../../config/repositories";
import { ROUTES } from "../../config/routes";
import { STATUS_TONES, getRepositoryStatusLabel, getStatusConfig } from "../../config/statusConfig";
import { getCertifiedDocument } from "../../services/certified.service";
import { formatDate } from "../../utils/date";

const TEXT = CERTIFIED_VIEWER_TEXT;

// One "label / value" pair of the certification card.
const InfoItem = ({ label, value }) => (
  <Box>
    <Text textStyle="caption">{label}</Text>
    <Text fontWeight="semibold" color="text.primary" wordBreak="break-word">
      {value || "—"}
    </Text>
  </Box>
);

// Certified Document Viewer – Screen 2 (S3-67, Certified p2). Route /projects/:id/certified/:itemId.
// Read-only view of one certified version: header with its state and version, Download and
// Back to library; the document preview (DocumentPreviewPane, S3-66); the certification
// information (certified by, date, approved use, limitations). A superseded or withdrawn
// version shows its state and that it is not offered for reuse. The two links under the
// certification card open read-only history dialogs (S3-73, CertifiedHistoryDialog).
const CertifiedDocumentPage = () => {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [historyKind, setHistoryKind] = useState(null); // open history dialog, or null

  useEffect(() => {
    let active = true;
    setDoc(null);
    setError(null);
    getCertifiedDocument(itemId)
      .then((result) => active && setDoc(result))
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [itemId, reloadCount]);

  const backToLibrary = () => navigate(ROUTES.CERTIFIED_REPOSITORY);

  if (error) {
    const notFound = error.status === 404;
    return (
      <EmptyState
        icon={FiAlertCircle}
        title={notFound ? TEXT.notFoundTitle : "Couldn't load the document"}
        message={error.message}
        actionLabel={notFound ? TEXT.backToLibrary : "Try again"}
        onAction={notFound ? backToLibrary : () => setReloadCount((n) => n + 1)}
      />
    );
  }

  if (!doc) {
    return (
      <Stack spacing={4} aria-busy="true">
        <Skeleton h="40px" w="50%" />
        <Grid templateColumns={{ base: "1fr", lg: "minmax(0, 2fr) minmax(0, 1fr)" }} gap={6}>
          <Skeleton h="420px" borderRadius="xl" />
          <Skeleton h="320px" borderRadius="xl" />
        </Grid>
      </Stack>
    );
  }

  const statusLabel = getRepositoryStatusLabel(REPOSITORY_KEYS.CERTIFIED, doc.status);
  const statusColor = `${STATUS_TONES[getStatusConfig(statusLabel).tone]}.fg`;
  const isNotReusable = NOT_REUSABLE_STATUSES.includes(doc.status);

  const downloadButton = (
    <Button variant="outline" leftIcon={<FiDownload />} isDisabled={!doc.canDownload}>
      {TEXT.download}
    </Button>
  );

  return (
    <Stack spacing={6}>
      <Flex align="flex-start" justify="space-between" gap={4} wrap="wrap">
        <Box minW={0}>
          <Heading as="h1" size="lg" color="text.primary">
            {doc.name}
          </Heading>
          <Text mt={1} fontWeight="bold" color={statusColor}>
            {statusLabel} | Version {doc.version}
          </Text>
          {isNotReusable && (
            <Text mt={1} textStyle="caption">
              {TEXT.notReusable}
            </Text>
          )}
        </Box>
        <HStack spacing={2}>
          {doc.canDownload ? (
            downloadButton
          ) : (
            <Tooltip label="Download is not available yet." hasArrow>
              {/* A disabled button gets no hover/focus events, so the tooltip sits on a wrapper. */}
              <Box as="span" display="inline-block" tabIndex={0}>
                {downloadButton}
              </Box>
            </Tooltip>
          )}
          <Button variant="outline" onClick={backToLibrary}>
            {TEXT.backToLibrary}
          </Button>
        </HStack>
      </Flex>

      <Grid templateColumns={{ base: "1fr", lg: "minmax(0, 2fr) minmax(0, 1fr)" }} gap={6}>
        {/* Both boxes stretch to the same height, as in the design. */}
        <DocumentPreviewPane fileName={doc.fileName} fileType={doc.fileType} sizeBytes={doc.sizeBytes} />

        {/* Title in normal case as in the design (a SectionCard title is shown in capitals). */}
        <SectionCard as="section" aria-label={TEXT.infoTitle} h="100%">
          <Stack spacing={4}>
            <Heading as="h2" size="md" color="text.primary">
              {TEXT.infoTitle}
            </Heading>
            <InfoItem label={TEXT.certifiedBy} value={doc.certifiedByName} />
            <InfoItem label={TEXT.certifiedDate} value={doc.certifiedAt && formatDate(doc.certifiedAt)} />
            <InfoItem label={TEXT.approvedUse} value={doc.approvedUse} />
            <InfoItem label={TEXT.limitations} value={doc.limitations} />
            <Stack spacing={2} pt={2}>
              <Button variant="outline" justifyContent="flex-start" onClick={() => setHistoryKind(CERTIFIED_HISTORY_KIND.REVIEW)}>
                {TEXT.reviewHistoryLink}
              </Button>
              <Button variant="outline" justifyContent="flex-start" onClick={() => setHistoryKind(CERTIFIED_HISTORY_KIND.EVIDENCE)}>
                {TEXT.evidenceHistoryLink}
              </Button>
            </Stack>
          </Stack>
        </SectionCard>
      </Grid>

      <CertifiedHistoryDialog
        isOpen={Boolean(historyKind)}
        onClose={() => setHistoryKind(null)}
        kind={historyKind}
        doc={doc}
      />
    </Stack>
  );
};

export default CertifiedDocumentPage;
