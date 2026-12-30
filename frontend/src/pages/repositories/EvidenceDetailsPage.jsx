// Evidence Details & Package Contents – Screen 3 (S3-08, Evidence p3).
// Route /projects/:id/evidence/:evidenceId (evidenceId = display ID, e.g. EV-001).
// Inspect the original evidence: package contents (FileManifestTree), the evidence record
// (category, source, status, limitations), version history (every version is kept, each
// with its own files), Download manifest, Download original (authorized users only) and
// Start intake review (while Pending Review or On Hold; opens Screen 4, S3-14).
// Picking a version in the history loads and shows that version's record and files.

import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Flex, Grid, Heading, Stack, Text } from "@chakra-ui/react";
import { FiAlertCircle, FiAlertTriangle, FiDownload, FiInfo } from "react-icons/fi";
import Button from "../../components/common/Button";
import DisplayIdChip from "../../components/common/DisplayIdChip";
import EmptyState from "../../components/common/EmptyState";
import FileManifestTree from "../../components/common/FileManifestTree";
import RepoStatusBadge from "../../components/common/RepoStatusBadge";
import SectionCard from "../../components/common/SectionCard";
import { useAppToast } from "../../components/common/Toast";
import VersionHistoryList from "../../components/prompts/VersionHistoryList";
import { INGESTION_STATUS, SECURITY_STATUS, isReviewable } from "../../config/evidence";
import { REPOSITORY_KEYS } from "../../config/repositories";
import { evidenceReviewPath } from "../../config/routes";
import {
  canDownloadOriginal,
  downloadEvidenceManifest,
  downloadEvidenceOriginal,
  getEvidence,
  getEvidenceVersion,
} from "../../services/evidence.service";
import { formatDateTime } from "../../utils/date";

const EVIDENCE = REPOSITORY_KEYS.EVIDENCE;

// One "Label: value" line of the Evidence record card.
const RecordLine = ({ label, children }) => (
  <Flex gap={2} fontSize="sm" wrap="wrap" align="center">
    <Text as="span" fontWeight="bold" color="text.primary" minW="130px">
      {label}
    </Text>
    <Box as="span" color="text.secondary" flex="1" minW="160px" whiteSpace="pre-wrap">
      {children || "—"}
    </Box>
  </Flex>
);

// Coloured note about the version's security scan / processing (reported, never hidden).
const VersionNote = ({ version }) => {
  let note = null;
  if (version.securityStatus === SECURITY_STATUS.QUARANTINED) {
    note = { tone: "danger", icon: FiAlertTriangle, text: "Quarantined by the security scan – this version cannot be used." };
  } else if (version.ingestionStatus === INGESTION_STATUS.PROCESSING) {
    note = { tone: "info", icon: FiInfo, text: "The package is being processed; its contents appear here when it finishes." };
  } else if (version.ingestionStatus === INGESTION_STATUS.FAILED) {
    note = { tone: "danger", icon: FiAlertTriangle, text: "The package could not be processed." };
  } else if (version.ingestionStatus === INGESTION_STATUS.PARTIAL) {
    note = { tone: "warning", icon: FiAlertTriangle, text: "Some files could not be processed – see the failed files below." };
  }
  if (!note) return null;
  const reasons = [...version.securityFindings, ...version.ingestionMessages]; // from the server
  return (
    <Flex
      gap={2}
      align="flex-start"
      p={3}
      mb={3}
      borderRadius="md"
      border="1px solid"
      bg={`status.${note.tone}.bg`}
      borderColor={`status.${note.tone}.border`}
      fontSize="sm"
      color="text.primary"
    >
      <Box as={note.icon} mt="2px" color={`status.${note.tone}.fg`} aria-hidden="true" />
      <Text>{[note.text, ...reasons].join(" ")}</Text>
    </Flex>
  );
};

const EvidenceDetailsPage = () => {
  const { id: projectId, evidenceId } = useParams();
  const navigate = useNavigate();
  const toast = useAppToast();
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [version, setVersion] = useState(null); // the version shown
  const [canDownload, setCanDownload] = useState(false);
  const pickedId = useRef(null); // ignore a slower answer for an earlier pick

  useEffect(() => {
    let isCurrent = true;
    setRecord(null);
    setError(null);
    setCanDownload(false);
    canDownloadOriginal(projectId)
      .then((allowed) => isCurrent && setCanDownload(allowed))
      .catch(() => {}); // the button stays hidden
    getEvidence(evidenceId, projectId)
      .then((data) => {
        if (!isCurrent) return;
        pickedId.current = data.id;
        setRecord(data);
        setVersion(data);
      })
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [evidenceId, projectId, reloadCount]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't load this evidence item"
        message={error.message}
        actionLabel="Try again"
        onAction={() => setReloadCount((n) => n + 1)}
      />
    );
  }

  if (!record) {
    return (
      <Text color="text.secondary" role="status">
        Loading evidence…
      </Text>
    );
  }

  const showVersion = async (id) => {
    pickedId.current = id;
    try {
      const data = id === record.id ? record : await getEvidenceVersion(id, projectId);
      if (pickedId.current === id) setVersion(data);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const historyItems = record.versions.map((v) => ({
    id: v.id,
    version: `v${v.version}`,
    status: v.status,
    summary: [
      v.isCurrent ? "Current submission" : "Retained historical version",
      [v.uploadedBy, formatDateTime(v.uploadedAt, "")].filter(Boolean).join(", "),
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  const download = (action) => action(version, projectId).catch((err) => toast.error(err.message));

  return (
    <Stack spacing={5}>
      <Flex justify="space-between" align="flex-start" gap={3} wrap="wrap">
        <Box>
          <Heading as="h1" size="lg" color="text.primary">
            {version.name}
          </Heading>
          <Flex align="center" gap={2} mt={2} wrap="wrap">
            <DisplayIdChip id={record.displayId} />
            <Text fontSize="sm" color="text.secondary">
              Version {version.version}
              {version.isCurrent ? " | Current submission" : " | Retained historical version"}
            </Text>
          </Flex>
        </Box>
        {isReviewable(record) && (
          <Button onClick={() => navigate(evidenceReviewPath(projectId, [record.displayId]))}>
            Start intake review
          </Button>
        )}
      </Flex>

      <Grid templateColumns={{ base: "1fr", lg: "1fr 1fr" }} gap={5} alignItems="start">
        <SectionCard title="Package contents">
          <VersionNote version={version} />
          <FileManifestTree rootLabel={version.fileName} files={version.files} />
        </SectionCard>

        <Stack spacing={5}>
          <SectionCard title="Evidence record">
            <Stack spacing={2.5}>
              <RecordLine label="Category">{version.category}</RecordLine>
              <RecordLine label="Source">{version.provenance}</RecordLine>
              <RecordLine label="Status">
                <RepoStatusBadge repository={EVIDENCE} status={version.status} size="sm" />
              </RecordLine>
              <RecordLine label="Known limitations">{version.limitations}</RecordLine>
              <RecordLine label="Manifest">
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<FiDownload />}
                  onClick={() => download(downloadEvidenceManifest)}
                  isDisabled={!version.files.length}
                >
                  Download manifest
                </Button>
              </RecordLine>
              {canDownload && (
                <RecordLine label="Original">
                  <Button variant="ghost" size="sm" leftIcon={<FiDownload />} onClick={() => download(downloadEvidenceOriginal)}>
                    Download original
                  </Button>
                  <Text as="span" fontSize="xs" color="text.muted" ml={1}>
                    (authorized users only)
                  </Text>
                </RecordLine>
              )}
            </Stack>
          </SectionCard>

          <VersionHistoryList
            versions={historyItems}
            selectedId={version.id}
            onSelect={(v) => showVersion(v.id)}
            showDetails={false}
          />
        </Stack>
      </Grid>
    </Stack>
  );
};

export default EvidenceDetailsPage;
