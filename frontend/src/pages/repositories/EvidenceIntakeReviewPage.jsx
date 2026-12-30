// Evidence Intake Review – Screen 4 (S3-14, Evidence p4).
// One item:  /projects/:id/evidence/:evidenceId/intake-review   (from Start intake review)
// Bulk:      /projects/:id/evidence-intake-review?ids=EV-004,EV-005 (from Review selected items)
// The same panel serves both: 7-item intake checklist, review record (reviewer, scope),
// limitations / exclusions with an excluded-file picker from each ZIP's manifest (a reason
// per excluded file), and Reject / Place on hold / Approve for use. Hold and reject ask for
// a reason (ReasonDialog). Approval history is shown below.
// Approval means suitable and authorized for use – not that the content is accurate.
// Only Pending Review and On Hold items can be reviewed; others are named and left out.
// Several items are sent as one batch: the server saves all of them or none.

import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Box, Checkbox, Flex, Grid, Heading, Stack, Text, Textarea } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import Button from "../../components/common/Button";
import Card from "../../components/common/Card";
import ChecklistPanel, { isChecklistComplete } from "../../components/common/ChecklistPanel";
import EmptyState from "../../components/common/EmptyState";
import { FIELD_STYLES } from "../../components/common/FormField";
import HistoryTimeline from "../../components/common/HistoryTimeline";
import ReasonDialog from "../../components/common/ReasonDialog";
import TextInput from "../../components/common/TextInput";
import { useAppToast } from "../../components/common/Toast";
import {
  INTAKE_CHECKLIST,
  INTAKE_DECISIONS,
  INTAKE_DECISION_LABELS,
  INTAKE_REVIEW_TEXT,
  isReviewable,
} from "../../config/evidence";
import { ROUTES, evidenceDetailsPath } from "../../config/routes";
import { getEvidence, reviewEvidence } from "../../services/evidence.service";

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};

// Signed-in user's name, shown as the reviewer (the server records who is signed in).
const getUserName = (user) =>
  `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim() || user?.email || "";

// Files excluded in an earlier review (e.g. before a hold) start ticked, with their reason:
// what is saved replaces the earlier list.
const getSavedExclusions = (record) =>
  Object.fromEntries(record.files.filter((f) => f.isExcluded).map((f) => [f.id, f.exclusionReason || ""]));

// Texts of the two reason dialogs.
const REASON_DIALOGS = {
  [INTAKE_DECISIONS.ON_HOLD]: { verb: "Place on hold", confirmLabel: "Place on hold", isDanger: false },
  [INTAKE_DECISIONS.REJECTED]: { verb: "Reject", confirmLabel: "Reject", isDanger: true },
};

// Excluded-file picker of one item: a checkbox per file of the ZIP; a ticked file needs a
// reason. value: { [file id]: reason } – an id in the object means "excluded". A single
// document has no file list, so there is nothing to exclude from it.
const ExcludedFilesPicker = ({ record, value, onChange, showName }) => {
  const files = record.files.filter((f) => f.id);
  return (
    <Box>
      <Text fontSize="sm" fontWeight="bold" color="text.primary" mb={2}>
        Excluded files{showName ? ` – ${record.displayId} ${record.name}` : ""}
      </Text>
      {files.length === 0 ? (
        <Text fontSize="sm" color="text.muted">
          No package files to exclude.
        </Text>
      ) : (
        <Stack spacing={2} maxH="320px" overflowY="auto">
          {files.map((f) => {
            const isExcluded = Object.prototype.hasOwnProperty.call(value, f.id);
            return (
              <Box key={f.id}>
                <Checkbox
                  isChecked={isExcluded}
                  colorScheme="navy"
                  onChange={(e) => {
                    const next = { ...value };
                    if (e.target.checked) next[f.id] = "";
                    else delete next[f.id];
                    onChange(next);
                  }}
                >
                  <Text as="span" fontSize="sm" color="text.primary" wordBreak="break-all">
                    {f.path}
                  </Text>
                </Checkbox>
                {isExcluded && (
                  <TextInput
                    mt={1}
                    ml={6}
                    w="calc(100% - 24px)"
                    size="sm"
                    aria-label={`Reason for excluding ${f.path}`}
                    placeholder="Reason for excluding this file"
                    value={value[f.id]}
                    onChange={(e) => onChange({ ...value, [f.id]: e.target.value })}
                  />
                )}
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
};

const EvidenceIntakeReviewPage = () => {
  const { id: projectId, evidenceId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useAppToast();
  const isBulk = !evidenceId;
  const idsParam = searchParams.get("ids") || "";
  const requestedIds = useMemo(
    () => (evidenceId ? [evidenceId] : idsParam.split(",").map((s) => s.trim()).filter(Boolean)),
    [evidenceId, idsParam]
  );

  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [answers, setAnswers] = useState({});
  const [limitations, setLimitations] = useState("");
  const [exclusions, setExclusions] = useState({}); // { [record id]: { [file id]: reason } }
  const [formError, setFormError] = useState("");
  const [checklistError, setChecklistError] = useState("");
  const [reasonFor, setReasonFor] = useState(null); // ON_HOLD | REJECTED while the dialog is open
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setRecords(null);
    setError(null);
    if (!requestedIds.length) {
      setError(new Error("No evidence items were selected for review."));
      return undefined;
    }
    Promise.all(requestedIds.map((id) => getEvidence(id, projectId)))
      .then((list) => {
        if (!isCurrent) return;
        setRecords(list);
        setExclusions(Object.fromEntries(list.map((r) => [r.id, getSavedExclusions(r)])));
        // One item: start from its recorded limitations.
        setLimitations(list.length === 1 ? list[0].limitations || "" : "");
      })
      .catch((err) => isCurrent && setError(err));
    return () => {
      isCurrent = false;
    };
  }, [requestedIds, projectId, reloadCount]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't load the evidence to review"
        message={error.message}
        actionLabel="Try again"
        onAction={() => setReloadCount((n) => n + 1)}
      />
    );
  }

  if (!records) {
    return (
      <Text color="text.secondary" role="status">
        Loading evidence…
      </Text>
    );
  }

  const reviewable = records.filter(isReviewable);
  const leftOut = records.filter((r) => !isReviewable(r));
  const single = !isBulk ? records[0] : null;

  const heading = single
    ? `${single.name} | v${single.version}`
    : `Intake review – ${reviewable.length} item${reviewable.length === 1 ? "" : "s"}`;
  const scope = single
    ? `package v${single.version} and manifest`
    : reviewable.map((r) => `${r.displayId} v${r.version}`).join(", ") + " and their manifests";

  // Approval history: newest first; in bulk mode each entry names its item.
  const history = records
    .flatMap((r) =>
      r.reviews.map((rev) => ({
        id: rev.id,
        person: rev.reviewer,
        date: rev.reviewedAt,
        decision: INTAKE_DECISION_LABELS[rev.decision] || rev.decision,
        reason: rev.reason,
        details: [
          `${isBulk ? `${r.displayId} · ` : ""}Version ${rev.version}`,
          rev.limitations && `Limitations: ${rev.limitations}`,
        ]
          .filter(Boolean)
          .join("\n"),
      }))
    )
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // [{ fileId, reason }] of all items for the service; null when a reason is missing.
  const buildExclusions = () => {
    const result = [];
    for (const r of reviewable) {
      const picked = Object.entries(exclusions[r.id] || {});
      const missing = picked.find(([, reason]) => !reason.trim());
      if (missing) {
        const file = r.files.find((f) => String(f.id) === missing[0]);
        setFormError(`Enter a reason for excluding ${file.path}.`);
        return null;
      }
      result.push(...picked.map(([id, reason]) => ({ fileId: Number(id), reason: reason.trim() })));
    }
    setFormError("");
    return result;
  };

  const save = async (decision, reason = "") => {
    const excluded = buildExclusions();
    if (!excluded) return;
    setIsSaving(true);
    try {
      await reviewEvidence(
        {
          evidenceIds: reviewable.map((r) => r.id),
          decision,
          checklist: answers,
          limitations,
          reason,
          excludedFiles: excluded,
        },
        projectId
      );
      const names = reviewable.map((r) => r.displayId).join(", ");
      toast.success(`${names}: ${INTAKE_DECISION_LABELS[decision]}`);
      setReasonFor(null);
      navigate(single ? evidenceDetailsPath(projectId, single.displayId) : ROUTES.EVIDENCE_REPOSITORY);
    } catch (err) {
      setFormError(err.message);
      setReasonFor(null);
    } finally {
      setIsSaving(false);
    }
  };

  const approve = () => {
    if (!isChecklistComplete(INTAKE_CHECKLIST, answers)) {
      setChecklistError("Tick every checklist item to approve for use.");
      return;
    }
    setChecklistError("");
    save(INTAKE_DECISIONS.APPROVED);
  };

  const askReason = (decision) => {
    if (buildExclusions()) setReasonFor(decision);
  };

  const dialog = reasonFor ? REASON_DIALOGS[reasonFor] : null;
  const canReview = reviewable.length > 0;

  return (
    <Stack spacing={5}>
      <Box>
        <Heading as="h1" size="lg" color="text.primary">
          {heading}
        </Heading>
        <Text fontSize="sm" color="text.secondary" mt={1}>
          {INTAKE_REVIEW_TEXT.purpose}
        </Text>
      </Box>

      {leftOut.length > 0 && (
        <Text
          role="status"
          fontSize="sm"
          p={3}
          borderRadius="md"
          border="1px solid"
          bg="status.warning.bg"
          borderColor="status.warning.border"
          color="text.primary"
        >
          Only Pending Review or On Hold evidence can be reviewed.{" "}
          {leftOut.map((r) => `${r.displayId} is ${r.status}`).join("; ")}
          {canReview ? " – left out of this review." : "."}
        </Text>
      )}

      {canReview && (
        <>
          {/* Both cards the same height, as in the design (stretch). */}
          <Grid templateColumns={{ base: "1fr", lg: "3fr 2fr" }} gap={5} alignItems="stretch">
            <Card>
              <ChecklistPanel
                title="Intake checklist"
                items={INTAKE_CHECKLIST}
                value={answers}
                onChange={(next) => {
                  setAnswers(next);
                  if (checklistError && isChecklistComplete(INTAKE_CHECKLIST, next)) setChecklistError("");
                }}
                error={checklistError}
              />
            </Card>

            <Card>
              <Stack spacing={4}>
                <Text as="h2" fontSize="md" fontWeight="bold" color="text.primary">
                  Review record
                </Text>
                <Box fontSize="sm" color="text.primary">
                  <Text>Reviewer: {getUserName(getStoredUser()) || "authorized project user"}</Text>
                  <Text>Scope: {scope}</Text>
                </Box>
                <Box>
                  <Text as="label" htmlFor="intake-limitations" fontSize="sm" fontWeight="bold" color="text.primary">
                    Limitations / exclusions
                  </Text>
                  <Textarea
                    id="intake-limitations"
                    {...FIELD_STYLES}
                    mt={1}
                    rows={3}
                    value={limitations}
                    onChange={(e) => setLimitations(e.target.value)}
                  />
                </Box>
                {reviewable.map((r) => (
                  <ExcludedFilesPicker
                    key={r.id}
                    record={r}
                    showName={isBulk}
                    value={exclusions[r.id] || {}}
                    onChange={(next) => setExclusions((prev) => ({ ...prev, [r.id]: next }))}
                  />
                ))}
                <Text fontSize="sm" color="text.secondary">
                  {INTAKE_REVIEW_TEXT.reasonHint}
                </Text>
              </Stack>
            </Card>
          </Grid>

          {formError && (
            <Text role="alert" fontSize="sm" color="text.alert">
              {formError}
            </Text>
          )}

          <Flex justify="space-between" gap={3} wrap="wrap">
            <Flex gap={3}>
              <Button variant="outline" onClick={() => askReason(INTAKE_DECISIONS.REJECTED)} isDisabled={isSaving}>
                Reject
              </Button>
              <Button variant="outline" onClick={() => askReason(INTAKE_DECISIONS.ON_HOLD)} isDisabled={isSaving}>
                Place on hold
              </Button>
            </Flex>
            <Button onClick={approve} isLoading={isSaving && !reasonFor} loadingText="Approve for use">
              Approve for use
            </Button>
          </Flex>
        </>
      )}

      <Card>
        <HistoryTimeline title="Approval history" items={history} />
      </Card>

      <ReasonDialog
        isOpen={Boolean(dialog)}
        onClose={() => setReasonFor(null)}
        onConfirm={(reason) => save(reasonFor, reason)}
        title={dialog ? `${dialog.verb}: ${reviewable.map((r) => r.displayId).join(", ")}` : ""}
        confirmLabel={dialog ? dialog.confirmLabel : "Confirm"}
        isDanger={dialog ? dialog.isDanger : false}
        isSaving={isSaving}
      />
    </Stack>
  );
};

export default EvidenceIntakeReviewPage;
