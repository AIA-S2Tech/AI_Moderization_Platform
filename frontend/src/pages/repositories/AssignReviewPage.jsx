// Assign Professional Review – Artifact Screen 3 (S3-45, Artifact p3).
// /projects/:id/artifacts/:artifactId/assign-review, from Assign review on the details page.
// The review is for one exact version, which is locked: the artifact's current version.
// One or more reviewers (each submits independently), review instructions, an optional due
// date and optional supporting documents (checklist, scorecard, instructions). The box on the
// left shows what reviewers get linked automatically, read-only: the version, its supporting
// outputs, the exact execution inputs and the evidence references.
// Supporting files, and Revision Required / Escalated / Reviewed / Certified artifacts,
// cannot be assigned – the page says why instead of showing the form.

import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Grid, Heading, Stack, Text, Textarea } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import Button from "../../components/common/Button";
import EmptyState from "../../components/common/EmptyState";
import FileUpload from "../../components/common/FileUpload";
import FormField, { FIELD_STYLES } from "../../components/common/FormField";
import ReviewerMultiSelect from "../../components/common/ReviewerMultiSelect";
import TextInput from "../../components/common/TextInput";
import { useAppToast } from "../../components/common/Toast";
import {
  ASSIGN_REVIEW_TEXT,
  REVIEW_ASSIGNMENT_LIMITS,
  getAssignBlockReason,
} from "../../config/artifacts";
import { artifactDetailsPath } from "../../config/routes";
import { assignReview, getArtifact, listArtifactReviewers } from "../../services/artifact.service";

const EMPTY_FORM = { reviewerIds: [], instructions: "", dueDate: "" };

// One line of the linked materials box: "Label: value", or "—" when not recorded.
const MaterialLine = ({ label, children }) => (
  <Text fontSize="sm" color="text.secondary">
    <Text as="span" fontWeight="semibold" color="text.primary">
      {label}:
    </Text>{" "}
    {children || "—"}
  </Text>
);

const AssignReviewPage = () => {
  const { id: projectId, artifactId } = useParams();
  const navigate = useNavigate();
  const toast = useAppToast();
  const [artifact, setArtifact] = useState(null);
  const [reviewers, setReviewers] = useState([]);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [documents, setDocuments] = useState([]);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setError(null);
    Promise.all([getArtifact(artifactId, projectId), listArtifactReviewers(projectId)])
      .then(([data, people]) => {
        if (!isCurrent) return;
        setArtifact(data);
        setReviewers(people);
      })
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [artifactId, projectId, reloadCount]);

  const reviewerOptions = useMemo(() => reviewers.map((r) => ({ value: r.id, label: r.name })), [reviewers]);

  const backToDetails = () => navigate(artifactDetailsPath(projectId, artifactId));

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

  const blockReason = getAssignBlockReason(artifact);
  if (blockReason) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title={`A review cannot be assigned for ${artifact.displayId} v${artifact.version}`}
        message={blockReason}
        actionLabel="Back to artifact"
        onAction={backToDetails}
      />
    );
  }

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.reviewerIds.length) next.reviewerIds = "Select at least one reviewer";
    if (documents.length > REVIEW_ASSIGNMENT_LIMITS.documents) {
      next.documents = `Attach at most ${REVIEW_ASSIGNMENT_LIMITS.documents} documents`;
    }
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setIsSaving(true);
    setSaveError("");
    try {
      await assignReview(
        {
          artifactId: artifact.displayId,
          version: artifact.version,
          reviewerIds: form.reviewerIds,
          instructions: form.instructions,
          dueDate: form.dueDate,
          documents,
        },
        projectId
      );
      const count = form.reviewerIds.length;
      toast.success(`Review of ${artifact.displayId} v${artifact.version} assigned to ${count} reviewer${count > 1 ? "s" : ""}`);
      backToDetails();
    } catch (err) {
      setSaveError(err.message);
      setIsSaving(false);
    }
  };

  const traceability = artifact.traceability || {};

  return (
    <Stack as="form" noValidate onSubmit={handleSubmit} spacing={5}>
      <Heading as="h1" size="lg" color="text.primary">
        {ASSIGN_REVIEW_TEXT.heading}
      </Heading>

      <Grid templateColumns={{ base: "1fr", lg: "3fr 2fr" }} gap={5} alignItems="start">
        <Stack spacing={4}>
          <TextInput
            label="Artifact version (locked)"
            isReadOnly
            value={`${artifact.displayId} | ${artifact.name} v${artifact.version}`}
          />
          <FormField label="Review instructions">
            <Textarea
              {...FIELD_STYLES}
              rows={4}
              maxLength={REVIEW_ASSIGNMENT_LIMITS.instructions}
              value={form.instructions}
              onChange={(e) => setField("instructions", e.target.value)}
              placeholder="e.g. Verify approved edits and confirm no unintended changes."
            />
          </FormField>

          <Box
            as="section"
            aria-labelledby="linked-materials-title"
            p={4}
            bg="bg.subtle"
            border="1px solid"
            borderColor="border.default"
            borderRadius="md"
          >
            <Heading as="h2" id="linked-materials-title" size="sm" color="text.primary" mb={2}>
              {ASSIGN_REVIEW_TEXT.linkedTitle}
            </Heading>
            <Text fontSize="sm" color="text.secondary" mb={3}>
              {ASSIGN_REVIEW_TEXT.linkedNote}
            </Text>
            <Stack spacing={1}>
              <MaterialLine label="Assigned version">{`${artifact.displayId} v${artifact.version}`}</MaterialLine>
              <MaterialLine label="Supporting outputs">
                {artifact.supportingFiles.map((f) => `${f.displayId} ${f.name}`).join(", ")}
              </MaterialLine>
              <MaterialLine label="Execution inputs">{traceability.execution}</MaterialLine>
              <MaterialLine label="Evidence">{traceability.evidence}</MaterialLine>
            </Stack>
          </Box>
        </Stack>

        <Stack spacing={4}>
          <ReviewerMultiSelect
            isRequired
            options={reviewerOptions}
            value={form.reviewerIds}
            onChange={(ids) => setField("reviewerIds", ids)}
            error={errors.reviewerIds}
          />
          <TextInput
            label="Due date (optional)"
            type="date"
            value={form.dueDate}
            onChange={(e) => setField("dueDate", e.target.value)}
          />
          <Box as="section" aria-labelledby="review-documents-title">
            <Text id="review-documents-title" fontSize="sm" fontWeight="semibold" color="text.primary" mb={1}>
              Supporting review documents (optional)
            </Text>
            <FileUpload
              hint={ASSIGN_REVIEW_TEXT.documentsHint}
              onFilesChange={(next) => {
                setDocuments(next);
                setErrors((prev) => ({ ...prev, documents: undefined }));
              }}
            />
            {errors.documents && (
              <Text role="alert" fontSize="sm" color="text.alert" mt={1}>
                {errors.documents}
              </Text>
            )}
          </Box>
        </Stack>
      </Grid>

      {saveError && (
        <Text role="alert" fontSize="sm" color="text.alert">
          Could not assign the review: {saveError}
        </Text>
      )}

      <Stack direction="row" justify="flex-end" spacing={3}>
        <Button variant="outline" onClick={backToDetails} isDisabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isSaving} loadingText="Assigning…">
          Assign review
        </Button>
      </Stack>
    </Stack>
  );
};

export default AssignReviewPage;
