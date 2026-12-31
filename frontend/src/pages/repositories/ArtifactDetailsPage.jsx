import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Flex, Grid, HStack, Heading, Stack, Text, Tooltip, useDisclosure } from "@chakra-ui/react";
import { FiAlertCircle, FiDownload, FiUpload } from "react-icons/fi";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import DisplayIdChip from "../../components/common/DisplayIdChip";
import EmptyState from "../../components/common/EmptyState";
import RepoStatusBadge from "../../components/common/RepoStatusBadge";
import SectionCard from "../../components/common/SectionCard";
import StatusBadge from "../../components/common/StatusBadge";
import TraceabilityPanel from "../../components/common/TraceabilityPanel";
import { useAppToast } from "../../components/common/Toast";
import CertifyDialog from "../../components/repository/CertifyDialog";
import DispositionDialog from "../../components/repository/DispositionDialog";
import EscalationBanner from "../../components/repository/EscalationBanner";
import UploadArtifactModal from "../../components/repository/UploadArtifactModal";
import {
  ARTIFACT_STATUS,
  DISPOSITION_OUTCOME_LABELS,
  VERSION_ORIGIN_LABELS,
  canRecordDisposition,
  getCertifyBlockReason,
} from "../../config/artifacts";
import { REPOSITORY_KEYS } from "../../config/repositories";
import { artifactAssignReviewPath } from "../../config/routes";
import { downloadArtifactFile, getArtifact } from "../../services/artifact.service";
import { formatDate } from "../../utils/date";

const ARTIFACTS = REPOSITORY_KEYS.ARTIFACTS;

// Review history of one version: the lead's latest recorded outcome, else the review summary.
const reviewHistoryText = (artifact, version) => {
  const outcome = artifact.dispositions.find((d) => d.version === version.version);
  if (outcome) {
    return `Outcome: ${DISPOSITION_OUTCOME_LABELS[outcome.outcome]} (${outcome.decidedByName}, ${formatDate(outcome.decidedAt)})`;
  }
  return version.reviewSummary || "—";
};

// Artifact Details & History – Screen 2 (S3-41, Artifact p2).
// One record for the work product: the current working version (status, created by / date,
// file, Upload new version), traceability, every retained version with its origin, status
// and review history, and the supporting files linked to it. Assign review opens Screen 3
// (S3-45); Record outcome is the project lead's disposition (S3-42); Certify (S3-74) is
// enabled only for a Reviewed version that is not Escalated. An Escalated
// artifact shows the blocked banner.
const ArtifactDetailsPage = () => {
  const { id: projectId, artifactId } = useParams();
  const navigate = useNavigate();
  const toast = useAppToast();
  const upload = useDisclosure();
  const disposition = useDisclosure();
  const certify = useDisclosure();
  const [artifact, setArtifact] = useState(null);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setError(null);
    getArtifact(artifactId, projectId)
      .then((data) => isCurrent && setArtifact(data))
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [artifactId, projectId, reloadCount]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't load this artifact"
        message={error.message}
        actionLabel="Try again"
        onAction={() => setReloadCount((n) => n + 1)}
      />
    );
  }

  if (!artifact) {
    return (
      <Text color="text.secondary" role="status">
        Loading artifact…
      </Text>
    );
  }

  const isEscalated = artifact.statusCode === ARTIFACT_STATUS.ESCALATED;
  const certifyBlockReason = getCertifyBlockReason(artifact);

  const versionColumns = [
    { key: "version", header: "Version", width: "100px" },
    { key: "origin", header: "Origin", render: (v) => VERSION_ORIGIN_LABELS[v.origin] || "—" },
    {
      key: "status",
      header: "Status",
      render: (v) => (v.status ? <RepoStatusBadge repository={ARTIFACTS} status={v.status} size="sm" /> : "—"),
    },
    { key: "reviewHistory", header: "Review history", render: (v) => reviewHistoryText(artifact, v) },
  ];

  return (
    <Stack spacing={5}>
      <Flex justify="space-between" align="flex-start" gap={3} wrap="wrap">
        <Box>
          <Heading as="h1" size="lg" color="text.primary">
            {artifact.name}
          </Heading>
          <Flex align="center" gap={2} mt={2} wrap="wrap">
            <DisplayIdChip id={artifact.displayId} />
            {artifact.provenanceLabel && <StatusBadge status={artifact.provenanceLabel} size="sm" />}
          </Flex>
        </Box>
        <HStack spacing={2}>
          {canRecordDisposition(artifact) && (
            <Button variant="outline" onClick={disposition.onOpen}>
              Record outcome
            </Button>
          )}
          <Tooltip label={certifyBlockReason} isDisabled={!certifyBlockReason} hasArrow shouldWrapChildren>
            <Button variant="outline" onClick={certify.onOpen} isDisabled={Boolean(certifyBlockReason)}>
              Certify
            </Button>
          </Tooltip>
          <Button onClick={() => navigate(artifactAssignReviewPath(projectId, artifact.displayId))}>
            Assign review
          </Button>
        </HStack>
      </Flex>

      {isEscalated && <EscalationBanner />}

      <Grid templateColumns={{ base: "1fr", lg: "2fr 1fr" }} gap={5} alignItems="stretch">
        <SectionCard
          title={
            <Flex as="span" align="center" gap={2} wrap="wrap">
              Current working version {artifact.version}
              <RepoStatusBadge repository={ARTIFACTS} status={artifact.statusCode} size="sm" />
            </Flex>
          }
        >
          <Stack spacing={2} fontSize="sm" color="text.secondary">
            <Text>{[artifact.workspace, artifact.deliverable].filter(Boolean).join(" / ")}</Text>
            <Text>
              Created by: {artifact.createdByName || "—"} | Created: {formatDate(artifact.createdAt)}
            </Text>
            <Text>File: {artifact.fileName || "—"}</Text>
          </Stack>
          <HStack spacing={3} mt={4} wrap="wrap">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<FiDownload />}
              onClick={() => downloadArtifactFile(artifact, projectId).catch((err) => toast.error(err.message))}
            >
              Open / download
            </Button>
            <Button variant="outline" size="sm" leftIcon={<FiUpload />} onClick={upload.onOpen}>
              Upload new version
            </Button>
          </HStack>
        </SectionCard>

        <TraceabilityPanel {...artifact.traceability} />
      </Grid>

      <SectionCard title="Versions" bodyPadding={0}>
        <DataTable
          columns={versionColumns}
          data={artifact.versions}
          rowKey="version"
          ariaLabel={`Versions of ${artifact.displayId}`}
        />
      </SectionCard>

      <SectionCard title="Supporting files">
        {artifact.supportingFiles.length ? (
          <Stack spacing={2}>
            {artifact.supportingFiles.map((file) => (
              <Flex key={file.id} align="center" gap={3} wrap="wrap" fontSize="sm">
                <DisplayIdChip id={file.displayId} size="sm" />
                <Text color="text.primary">{file.name}</Text>
                <Text color="text.secondary">v{file.version}</Text>
                <RepoStatusBadge repository={ARTIFACTS} status={file.statusCode} size="sm" />
              </Flex>
            ))}
          </Stack>
        ) : (
          <Text fontSize="sm" color="text.secondary">
            No supporting files linked to this artifact.
          </Text>
        )}
      </SectionCard>

      <UploadArtifactModal
        isOpen={upload.isOpen}
        onClose={upload.onClose}
        parentId={artifact.id}
        onUploaded={() => setReloadCount((n) => n + 1)}
      />
      <DispositionDialog
        isOpen={disposition.isOpen}
        onClose={disposition.onClose}
        artifact={artifact}
        onRecorded={() => setReloadCount((n) => n + 1)}
      />
      <CertifyDialog
        isOpen={certify.isOpen}
        onClose={certify.onClose}
        artifact={artifact}
        onCertified={() => setReloadCount((n) => n + 1)}
      />
    </Stack>
  );
};

export default ArtifactDetailsPage;
