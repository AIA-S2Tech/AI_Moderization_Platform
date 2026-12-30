// Perform & Record Review – Artifact Screen 4 (S3-50, Artifact p4).
// /my-review-assignments/:artifactId/:version, from a row of My review assignments.
// Left: the review materials, read-only – open / download the assigned version, the
// supporting materials (parent version, supporting outputs, exact evidence and execution
// inputs, the lead's review documents) and the instructions.
// Right: review comments / findings, supporting attachments and the recommendation, with
// Save draft and Submit review. A recommendation is needed to submit (and, from the API,
// comments for Revision required or Escalate). A submitted review opens read-only, and so does
// a review the signed-in user cannot edit. The reviewer never changes the artifact or the evidence.

import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Box, Flex, Grid, Heading, Stack, Text, Textarea } from "@chakra-ui/react";
import { FiAlertCircle, FiDownload } from "react-icons/fi";
import Button from "../../components/common/Button";
import EmptyState from "../../components/common/EmptyState";
import FileUpload from "../../components/common/FileUpload";
import FormField, { FIELD_STYLES } from "../../components/common/FormField";
import RecommendationSelect from "../../components/common/RecommendationSelect";
import StatusBadge from "../../components/common/StatusBadge";
import { useAppToast } from "../../components/common/Toast";
import { PERFORM_REVIEW_TEXT, RECOMMENDATION_LABELS, REVIEW_ASSIGNMENT_STATUS } from "../../config/artifacts";
import { downloadReviewVersion, getMyReview, saveReviewDraft, submitReview } from "../../services/artifact.service";
import { formatDate } from "../../utils/date";

const EMPTY_FORM = { comments: "", recommendation: "" };

const formOf = (review) => ({
  comments: review?.comments || "",
  recommendation: review?.recommendation || "",
});

// "Label: value" in the materials box; nothing is shown for a value that was not recorded.
const MaterialLine = ({ label, children }) =>
  children ? (
    <Text fontSize="sm" color="text.secondary">
      <Text as="span" fontWeight="semibold" color="text.primary">
        {label}:
      </Text>{" "}
      {children}
    </Text>
  ) : null;

const FieldLabel = ({ id, children }) => (
  <Text id={id} fontSize="sm" fontWeight="semibold" color="text.primary" mb={1}>
    {children}
  </Text>
);

const PerformReviewPage = () => {
  const { artifactId, version } = useParams();
  const toast = useAppToast();
  const [review, setReview] = useState(null);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [attachments, setAttachments] = useState([]);
  const [uploadKey, setUploadKey] = useState(0); // empties the file list after saving
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [savingAs, setSavingAs] = useState(null); // "draft" | "submit" while saving

  useEffect(() => {
    let isCurrent = true;
    setError(null);
    getMyReview(artifactId, version)
      .then((data) => {
        if (!isCurrent) return;
        setReview(data);
        setForm(formOf(data.review));
      })
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [artifactId, version, reloadCount]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't open this review"
        message={error.message}
        actionLabel="Try again"
        onAction={() => setReloadCount((n) => n + 1)}
      />
    );
  }

  if (!review) {
    return (
      <Text color="text.secondary" role="status">
        Loading review…
      </Text>
    );
  }

  const isSubmitted = review.statusCode === REVIEW_ASSIGNMENT_STATUS.SUBMITTED;
  const isReadOnly = isSubmitted || !review.canEdit;
  const { materials } = review;
  const savedAttachments = review.review?.attachments || [];

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const openArtifact = () => downloadReviewVersion(review).catch((err) => toast.error(err.message));

  const save = async (asDraft) => {
    if (!asDraft && !form.recommendation) {
      setErrors({ recommendation: "Select a recommendation to submit the review" });
      return;
    }
    setSavingAs(asDraft ? "draft" : "submit");
    setSaveError("");
    try {
      const saveFn = asDraft ? saveReviewDraft : submitReview;
      const updated = await saveFn({
        assignmentId: review.assignmentId,
        comments: form.comments,
        recommendation: form.recommendation,
        attachments,
      });
      setReview(updated);
      setAttachments([]);
      setUploadKey((n) => n + 1);
      toast.success(
        asDraft
          ? `Draft review of ${review.displayId} v${review.version} saved`
          : `Review of ${review.displayId} v${review.version} submitted`
      );
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSavingAs(null);
    }
  };

  return (
    <Stack spacing={5}>
      <Heading as="h1" size="lg" color="text.primary">
        Review: {review.artifactName}
      </Heading>

      <Grid templateColumns={{ base: "1fr", lg: "2fr 3fr" }} gap={5} alignItems="start">
        <Box
          as="section"
          aria-labelledby="review-materials-title"
          p={5}
          bg="bg.subtle"
          border="1px solid"
          borderColor="border.default"
          borderRadius="md"
        >
          <Heading as="h2" id="review-materials-title" size="sm" color="text.primary" mb={3}>
            {PERFORM_REVIEW_TEXT.materialsTitle}
          </Heading>
          <Stack spacing={4}>
            <Box>
              <MaterialLine label="Assigned version">{`${review.displayId} v${review.version}`}</MaterialLine>
              {!review.isCurrentVersion && (
                <Text fontSize="sm" color="text.secondary" mt={1}>
                  {PERFORM_REVIEW_TEXT.olderVersionNote}
                </Text>
              )}
              {/* Always the assigned (locked) version's own file. */}
              {review.downloadPath && (
                <Button variant="outline" size="sm" leftIcon={<FiDownload />} mt={2} onClick={openArtifact}>
                  Open / download artifact
                </Button>
              )}
            </Box>

            <Box>
              <Text fontSize="sm" fontWeight="semibold" color="text.primary">
                Supporting materials:
              </Text>
              <Stack spacing={1} mt={1}>
                <MaterialLine label="Parent version">{materials.parent}</MaterialLine>
                <MaterialLine label="Supporting outputs">
                  {materials.supportingFiles.map((f) => `${f.displayId} ${f.name}`).join(", ")}
                </MaterialLine>
                <MaterialLine label="Execution inputs">{materials.execution}</MaterialLine>
                <MaterialLine label="Prompt">{materials.prompt}</MaterialLine>
                <MaterialLine label="Evidence">{materials.evidence}</MaterialLine>
                <MaterialLine label="Review documents">
                  {materials.documents.map((d) => d.name).join(", ")}
                </MaterialLine>
                {!materials.parent &&
                  !materials.supportingFiles.length &&
                  !materials.execution &&
                  !materials.prompt &&
                  !materials.evidence &&
                  !materials.documents.length && (
                    <Text fontSize="sm" color="text.secondary">
                      None linked.
                    </Text>
                  )}
              </Stack>
            </Box>

            <MaterialLine label="Instructions">{review.instructions || "—"}</MaterialLine>
          </Stack>
        </Box>

        {isReadOnly ? (
          <Stack spacing={4}>
            {isSubmitted && (
              <Text fontSize="sm" color="text.secondary" role="status">
                {PERFORM_REVIEW_TEXT.submittedNote} Submitted: {formatDate(review.review?.submittedAt)}
              </Text>
            )}
            <Box>
              <FieldLabel>Review comments / findings</FieldLabel>
              <Text fontSize="sm" color="text.primary" whiteSpace="pre-wrap" overflowWrap="anywhere">
                {review.review?.comments || "—"}
              </Text>
            </Box>
            <Box>
              <FieldLabel>Supporting attachments</FieldLabel>
              <Text fontSize="sm" color="text.primary">
                {savedAttachments.map((f) => f.name).join(", ") || "—"}
              </Text>
            </Box>
            <Box>
              <FieldLabel>Recommendation</FieldLabel>
              {review.review?.recommendation ? (
                <StatusBadge status={RECOMMENDATION_LABELS[review.review.recommendation]} />
              ) : (
                <Text fontSize="sm" color="text.primary">
                  —
                </Text>
              )}
            </Box>
          </Stack>
        ) : (
          <Stack spacing={4}>
            <FormField label="Review comments / findings">
              <Textarea
                {...FIELD_STYLES}
                rows={5}
                value={form.comments}
                onChange={(e) => setField("comments", e.target.value)}
                placeholder="e.g. Approved edits verified. Confirm aggregate record count before acceptance."
              />
            </FormField>

            <Box as="section" aria-labelledby="review-attachments-title">
              <FieldLabel id="review-attachments-title">Supporting attachments (optional)</FieldLabel>
              {savedAttachments.length > 0 && (
                <Text fontSize="sm" color="text.secondary" mb={2}>
                  Saved: {savedAttachments.map((f) => f.name).join(", ")}
                </Text>
              )}
              <FileUpload key={uploadKey} hint={PERFORM_REVIEW_TEXT.attachmentsHint} onFilesChange={setAttachments} />
            </Box>

            <RecommendationSelect
              placeholder="Revision required / Accept / Escalate"
              value={form.recommendation}
              onChange={(value) => setField("recommendation", value)}
              error={errors.recommendation}
              helpText="Required to submit the review"
            />

            {saveError && (
              <Text role="alert" fontSize="sm" color="text.alert">
                Could not save the review: {saveError}
              </Text>
            )}

            <Flex justify="flex-end" gap={3} wrap="wrap">
              <Button
                variant="outline"
                onClick={() => save(true)}
                isLoading={savingAs === "draft"}
                loadingText="Saving…"
                isDisabled={Boolean(savingAs)}
              >
                Save draft
              </Button>
              <Button
                onClick={() => save(false)}
                isLoading={savingAs === "submit"}
                loadingText="Submitting…"
                isDisabled={Boolean(savingAs)}
              >
                Submit review
              </Button>
            </Flex>
          </Stack>
        )}
      </Grid>
    </Stack>
  );
};

export default PerformReviewPage;
