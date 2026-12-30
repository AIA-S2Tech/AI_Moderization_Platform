// Lead disposition dialog (S3-42, Artifact p3-p5).
// The project lead records the overall outcome for one artifact version: Accept, Revision
// required or Escalate. Every reviewer's recommendation is shown side by side for reference;
// nothing is accepted automatically from them. A summary is required unless Accept;
// follow-up work is optional. Escalate blocks the artifact (EscalationBanner).
//
// Props:
//   isOpen, onClose : modal state
//   artifact        : from getArtifact (displayId, name, version, reviews)
//   onRecorded      : optional (updatedArtifact) => void after the outcome is saved
//
// e.g. <DispositionDialog isOpen={dlg.isOpen} onClose={dlg.onClose} artifact={artifact} onRecorded={setArtifact} />

import React, { useEffect, useState } from "react";
import { Box, Flex, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import Button from "../common/Button";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import Select from "../common/Select";
import StatusBadge from "../common/StatusBadge";
import { useAppToast } from "../common/Toast";
import {
  ARTIFACT_STATUS,
  ARTIFACT_DETAILS_TEXT,
  DISPOSITION_OUTCOME,
  DISPOSITION_OUTCOME_LABELS,
  RECOMMENDATION_LABELS,
} from "../../config/artifacts";
import { recordDisposition } from "../../services/artifact.service";

const FORM_ID = "disposition-form";
const OUTCOME_OPTIONS = Object.entries(DISPOSITION_OUTCOME_LABELS).map(([value, label]) => ({ value, label }));
const EMPTY_FORM = { outcome: "", summary: "", followUp: "" };

// One reviewer's submitted recommendation.
const ReviewCard = ({ review }) => (
  <Box p={3} border="1px solid" borderColor="border.default" borderRadius="md" bg="bg.subtle" minW={0}>
    <Flex justify="space-between" align="center" gap={2} wrap="wrap">
      <Text fontWeight="semibold" color="text.primary" overflowWrap="anywhere">
        {review.reviewerName}
      </Text>
      <StatusBadge status={RECOMMENDATION_LABELS[review.recommendation] || review.recommendation} size="sm" />
    </Flex>
    <Text fontSize="sm" color="text.secondary" mt={2} whiteSpace="pre-wrap" overflowWrap="anywhere">
      {review.comments || "No comments."}
    </Text>
  </Box>
);

const DispositionDialog = ({ isOpen, onClose, artifact, onRecorded }) => {
  const toast = useAppToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY_FORM);
    setErrors({});
    setSaveError("");
  }, [isOpen]);

  if (!artifact) return null;
  const reviews = artifact.reviews || [];
  // An escalation is resolved only with a summary of how – Accept too (same rule as the API).
  const isEscalated = artifact.statusCode === ARTIFACT_STATUS.ESCALATED;
  const summaryRequired = form.outcome !== "" && (isEscalated || form.outcome !== DISPOSITION_OUTCOME.ACCEPT);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.outcome) next.outcome = "Select an outcome";
    if (summaryRequired && !form.summary.trim()) {
      next.summary = isEscalated ? "Enter how the escalation was resolved" : "Enter a summary – required unless Accept";
    }
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setIsSaving(true);
    setSaveError("");
    try {
      const updated = await recordDisposition({
        artifactId: artifact.id,
        versionId: artifact.versionId,
        outcome: form.outcome,
        summary: form.summary,
        followUp: form.followUp,
      });
      toast.success(`${artifact.displayId} v${artifact.version}: ${DISPOSITION_OUTCOME_LABELS[form.outcome]} recorded`);
      onRecorded?.(updated);
      onClose();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const footer = (
    <>
      <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
        Cancel
      </Button>
      <Button type="submit" form={FORM_ID} isLoading={isSaving} loadingText="Saving…">
        Record outcome
      </Button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Record review outcome: ${artifact.displayId} v${artifact.version}`}
      size="3xl"
      footer={footer}
    >
      <Stack as="form" id={FORM_ID} noValidate onSubmit={handleSubmit} spacing={4}>
        <Text fontSize="sm" color="text.secondary">
          {ARTIFACT_DETAILS_TEXT.dispositionNote}
        </Text>

        <Box>
          <Text textStyle="label" mb={2}>
            Reviewer recommendations ({reviews.length})
          </Text>
          {reviews.length ? (
            <SimpleGrid columns={{ base: 1, md: Math.min(reviews.length, 3) }} spacing={3}>
              {reviews.map((review) => (
                <ReviewCard key={review.id} review={review} />
              ))}
            </SimpleGrid>
          ) : (
            <Text fontSize="sm" color="text.secondary">
              No reviews submitted yet.
            </Text>
          )}
        </Box>

        <Select
          label="Outcome"
          isRequired
          placeholder="Select an outcome"
          options={OUTCOME_OPTIONS}
          value={form.outcome}
          onChange={(value) => setField("outcome", value)}
          error={errors.outcome}
        />

        <FormField
          label="Summary"
          isRequired={summaryRequired}
          error={errors.summary}
          helpText={
            isEscalated
              ? "How the escalation was resolved. Required."
              : "How conflicting findings were resolved. Required unless Accept."
          }
        >
          <Textarea
            {...FIELD_STYLES}
            rows={3}
            value={form.summary}
            onChange={(e) => setField("summary", e.target.value)}
          />
        </FormField>

        <FormField label="Follow-up work (optional)">
          <Textarea
            {...FIELD_STYLES}
            rows={2}
            value={form.followUp}
            onChange={(e) => setField("followUp", e.target.value)}
            placeholder="e.g. Add the two missing batch components and upload a new version."
          />
        </FormField>

        {saveError && (
          <Text role="alert" fontSize="sm" color="text.alert">
            Could not record the outcome: {saveError}
          </Text>
        )}
      </Stack>
    </Modal>
  );
};

export default DispositionDialog;
