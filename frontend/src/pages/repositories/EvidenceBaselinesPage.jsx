// Evidence Baselines – Screen 5 (S3-15, Evidence p5). Route /projects/:id/evidence-baselines.
// "Create baseline v1.2 (draft)": a table of the project's evidence with Use (yes / no),
// item, version, intake status and Selection. Only Approved for Use items can be included
// (others show Not eligible); all eligible items start included, or the saved draft's items. Purpose / reason field,
// View prior baseline, baseline history, and Authorize baseline (ConfirmDialog).
// Authorized baselines are fixed lists of evidence versions: they open read-only and are
// never changed – a new baseline is authorized instead.
// Authorize saves the selection as the project's draft and then authorizes it; if the server
// refuses the authorization, the draft stays saved and is shown here again.

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Box, Checkbox, Flex, Heading, Stack, Text, Textarea, useDisclosure } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import Button from "../../components/common/Button";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import DisplayIdChip from "../../components/common/DisplayIdChip";
import EmptyState from "../../components/common/EmptyState";
import FormField, { FIELD_STYLES } from "../../components/common/FormField";
import HistoryTimeline from "../../components/common/HistoryTimeline";
import Modal from "../../components/common/Modal";
import RepoStatusBadge from "../../components/common/RepoStatusBadge";
import { useAppToast } from "../../components/common/Toast";
import {
  EVIDENCE_BASELINE_SELECTION,
  EVIDENCE_BASELINE_STATUS,
  EVIDENCE_BASELINE_STATUS_LABELS,
} from "../../config/evidence";
import { REPOSITORY_KEYS } from "../../config/repositories";
import {
  authorizeEvidenceBaseline,
  getEvidenceBaseline,
  getEvidenceBaselines,
  getNextBaselineVersion,
  listBaselineEvidence,
} from "../../services/evidence.service";
import { formatDateTime } from "../../utils/date";

// Read-only view of one authorized baseline.
const BaselineView = ({ baseline, onClose }) => (
  <Modal
    isOpen={Boolean(baseline)}
    onClose={onClose}
    title={baseline ? `Baseline ${baseline.version} (read-only)` : ""}
    size="2xl"
    footer={
      <Button variant="outline" onClick={onClose}>
        Close
      </Button>
    }
  >
    {baseline && (
      <Stack spacing={4}>
        <Box fontSize="sm" color="text.primary">
          <Text>Status: {EVIDENCE_BASELINE_STATUS_LABELS[baseline.status] || baseline.status}</Text>
          <Text>
            Authorized by: {baseline.authorizedBy || "—"}, {formatDateTime(baseline.authorizedAt)}
          </Text>
          <Text>Purpose / reason: {baseline.purpose || "—"}</Text>
        </Box>
        <DataTable
          isOutlined
          size="sm"
          minWidth="0"
          rowKey="evidenceId"
          ariaLabel={`Evidence in baseline ${baseline.version}`}
          columns={[
            { key: "displayId", header: "ID", width: "110px", render: (r) => <DisplayIdChip id={r.displayId} /> },
            { key: "name", header: "Evidence item" },
            { key: "version", header: "Version" },
          ]}
          data={baseline.items}
        />
      </Stack>
    )}
  </Modal>
);

const EvidenceBaselinesPage = () => {
  const { id: projectId } = useParams();
  const toast = useAppToast();
  const confirm = useDisclosure();
  const historyDialog = useDisclosure();

  const [rows, setRows] = useState(null);
  const [baselines, setBaselines] = useState([]); // newest first, a draft on top
  const [error, setError] = useState(null);
  const [included, setIncluded] = useState([]); // evidence ids in the draft
  const [purpose, setPurpose] = useState("");
  const [viewing, setViewing] = useState(null); // baseline opened read-only
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, history] = await Promise.all([listBaselineEvidence(projectId), getEvidenceBaselines(projectId)]);
      const hasDraft = history[0]?.status === EVIDENCE_BASELINE_STATUS.DRAFT;
      const draft = hasDraft ? await getEvidenceBaseline(history[0].id, projectId) : null;
      const inDraft = draft && draft.items.map((item) => item.evidenceId);
      setRows(list);
      setBaselines(history);
      setPurpose((draft && draft.purpose) || "");
      // Without a saved draft, every eligible item starts included.
      setIncluded(list.filter((r) => r.isEligible && (!inDraft || inDraft.includes(r.id))).map((r) => r.id));
    } catch (err) {
      setError(err);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <EmptyState
        icon={FiAlertCircle}
        title="Couldn't load evidence baselines"
        message={error.message}
        actionLabel="Try again"
        onAction={load}
      />
    );
  }

  if (!rows) {
    return (
      <Text color="text.secondary" role="status">
        Loading evidence…
      </Text>
    );
  }

  const nextVersion = getNextBaselineVersion(baselines);
  const draft = baselines.find((b) => b.status === EVIDENCE_BASELINE_STATUS.DRAFT);
  const authorized = baselines.filter((b) => b !== draft);
  const prior = authorized[0];
  const selectedRows = rows.filter((r) => included.includes(r.id));

  const toggle = (row, isOn) =>
    setIncluded((prev) => (isOn ? [...prev, row.id] : prev.filter((id) => id !== row.id)));

  const selectionOf = (row) => {
    if (!row.isEligible) return EVIDENCE_BASELINE_SELECTION.NOT_ELIGIBLE;
    return included.includes(row.id) ? EVIDENCE_BASELINE_SELECTION.INCLUDED : EVIDENCE_BASELINE_SELECTION.NOT_INCLUDED;
  };

  const columns = [
    {
      key: "use",
      header: "Use",
      width: "90px",
      render: (row) =>
        row.isEligible ? (
          <Checkbox
            colorScheme="navy"
            isChecked={included.includes(row.id)}
            onChange={(e) => toggle(row, e.target.checked)}
            aria-label={`Use ${row.displayId} v${row.version} in the baseline`}
          >
            <Text as="span" fontSize="sm">
              {included.includes(row.id) ? "Yes" : "No"}
            </Text>
          </Checkbox>
        ) : (
          "No"
        ),
    },
    { key: "name", header: "Evidence item", render: (row) => `${row.displayId} ${row.name}` },
    { key: "version", header: "Version" },
    {
      key: "status",
      header: "Intake status",
      render: (row) => <RepoStatusBadge repository={REPOSITORY_KEYS.EVIDENCE} status={row.status} size="sm" />,
    },
    { key: "selection", header: "Selection", render: selectionOf },
  ];

  const authorize = async () => {
    setIsSaving(true);
    try {
      const baseline = await authorizeEvidenceBaseline(
        { draftId: draft?.id, evidenceIds: included, purpose: purpose.trim() },
        projectId
      );
      toast.success(`Baseline ${baseline.version} authorized`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      confirm.onClose();
      await load(); // also after a refusal: the draft was saved, or an item's status changed
      setIsSaving(false);
    }
  };

  const openBaseline = (id) =>
    getEvidenceBaseline(id, projectId)
      .then(setViewing)
      .catch((err) => toast.error(err.message));

  const historyItems = authorized.map((b) => ({
    id: b.id,
    person: b.authorizedBy,
    date: b.authorizedAt,
    decision: EVIDENCE_BASELINE_STATUS_LABELS[b.status] || b.status,
    details: [`Baseline ${b.version} · ${b.itemCount} evidence version${b.itemCount === 1 ? "" : "s"}`, b.purpose]
      .filter(Boolean)
      .join("\n"),
    action: (
      <Button variant="ghost" size="sm" onClick={() => openBaseline(b.id)}>
        View
      </Button>
    ),
  }));

  return (
    <Stack spacing={4}>
      <Flex align="center" justify="space-between" gap={3} wrap="wrap">
        <Heading as="h1" size="lg" color="text.primary">
          Create baseline {nextVersion} (draft)
        </Heading>
        <Button variant="outline" onClick={historyDialog.onOpen}>
          View baseline history
        </Button>
      </Flex>

      <DataTable
        isOutlined
        columns={columns}
        data={rows}
        ariaLabel={`Evidence for baseline ${nextVersion}`}
        emptyState={<EmptyState title="No evidence yet" message="Upload and approve evidence before creating a baseline." />}
      />

      <FormField label="Baseline purpose / reason">
        <Textarea {...FIELD_STYLES} rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
      </FormField>

      <Flex justify="space-between" gap={3} wrap="wrap">
        {prior ? (
          <Button variant="outline" onClick={() => openBaseline(prior.id)}>
            View prior baseline {prior.version}
          </Button>
        ) : (
          <Box />
        )}
        <Button onClick={confirm.onOpen} isDisabled={selectedRows.length === 0}>
          Authorize baseline
        </Button>
      </Flex>

      <ConfirmDialog
        isOpen={confirm.isOpen}
        onClose={confirm.onClose}
        onConfirm={authorize}
        title={`Authorize baseline ${nextVersion}`}
        message={`Baseline ${nextVersion} will fix these evidence versions: ${selectedRows
          .map((r) => `${r.displayId} v${r.version}`)
          .join(", ")}. An authorized baseline cannot be changed; earlier baselines stay as they are.`}
        confirmLabel="Authorize baseline"
        isConfirmLoading={isSaving}
      />

      <Modal
        isOpen={historyDialog.isOpen}
        onClose={historyDialog.onClose}
        title="Baseline history"
        size="lg"
        footer={
          <Button variant="outline" onClick={historyDialog.onClose}>
            Close
          </Button>
        }
      >
        <HistoryTimeline items={historyItems} emptyText="No baselines authorized yet." />
      </Modal>

      <BaselineView baseline={viewing} onClose={() => setViewing(null)} />
    </Stack>
  );
};

export default EvidenceBaselinesPage;
