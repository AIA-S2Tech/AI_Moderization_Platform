// Evidence Baselines – Screen 5 (S3-15, Evidence p5). Route /projects/:id/evidence-baselines.
// "Create baseline v1.2 (draft)": a table of the project's evidence with Use (yes / no),
// item, version, intake status and Selection. Only Approved for Use items can be included
// (others show Not eligible); all eligible items start included. Purpose / reason field,
// View prior baseline, baseline history, and Authorize baseline (ConfirmDialog).
// Authorized baselines are fixed lists of evidence versions: they open read-only and are
// never changed – a new baseline is authorized instead.
// The draft lives on this page until it is authorized (saving drafts comes with the API, S3-21).

import React, { useCallback, useEffect, useState } from "react";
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
  EVIDENCE_BASELINE_STATUS_LABELS,
  EVIDENCE_STATUS,
} from "../../config/evidence";
import { REPOSITORY_KEYS } from "../../config/repositories";
import {
  authorizeEvidenceBaseline,
  getEvidenceBaselines,
  getNextBaselineVersion,
  listEvidence,
} from "../../services/evidence.service";
import { formatDateTime } from "../../utils/date";

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};

// Signed-in user's name – recorded as "Authorized by".
const getUserName = (user) =>
  `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim() || user?.email || "";

const isEligible = (row) => row.statusCode === EVIDENCE_STATUS.APPROVED_FOR_USE;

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
  const toast = useAppToast();
  const confirm = useDisclosure();
  const historyDialog = useDisclosure();

  const [rows, setRows] = useState(null);
  const [baselines, setBaselines] = useState([]);
  const [error, setError] = useState(null);
  const [included, setIncluded] = useState([]); // evidence ids in the draft
  const [purpose, setPurpose] = useState("");
  const [viewing, setViewing] = useState(null); // baseline opened read-only
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, history] = await Promise.all([listEvidence(), getEvidenceBaselines()]);
      setRows(list);
      setBaselines(history);
      // A new draft starts with every eligible item included.
      setIncluded(list.filter(isEligible).map((r) => r.id));
    } catch (err) {
      setError(err);
    }
  }, []);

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
  const prior = baselines[0];
  const selectedRows = rows.filter((r) => included.includes(r.id));

  const toggle = (row, isOn) =>
    setIncluded((prev) => (isOn ? [...prev, row.id] : prev.filter((id) => id !== row.id)));

  const selectionOf = (row) => {
    if (!isEligible(row)) return EVIDENCE_BASELINE_SELECTION.NOT_ELIGIBLE;
    return included.includes(row.id) ? EVIDENCE_BASELINE_SELECTION.INCLUDED : EVIDENCE_BASELINE_SELECTION.NOT_INCLUDED;
  };

  const columns = [
    {
      key: "use",
      header: "Use",
      width: "90px",
      render: (row) =>
        isEligible(row) ? (
          <Checkbox
            colorScheme="navy"
            isChecked={included.includes(row.id)}
            onChange={(e) => toggle(row, e.target.checked)}
            aria-label={`Use ${row.displayId} in the baseline`}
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
      render: (row) => <RepoStatusBadge repository={REPOSITORY_KEYS.EVIDENCE} status={row.statusCode} size="sm" />,
    },
    { key: "selection", header: "Selection", render: selectionOf },
  ];

  const authorize = async () => {
    setIsSaving(true);
    try {
      const baseline = await authorizeEvidenceBaseline({
        evidenceIds: included,
        purpose,
        authorizedBy: getUserName(getStoredUser()) || undefined,
      });
      confirm.onClose();
      toast.success(`Baseline ${baseline.version} authorized`);
      setPurpose("");
      await load();
    } catch (err) {
      confirm.onClose();
      toast.error(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const historyItems = baselines.map((b) => ({
    id: b.id,
    person: b.authorizedBy,
    date: b.authorizedAt,
    decision: EVIDENCE_BASELINE_STATUS_LABELS[b.status] || b.status,
    details: [`Baseline ${b.version} · ${b.items.length} evidence version${b.items.length === 1 ? "" : "s"}`, b.purpose]
      .filter(Boolean)
      .join("\n"),
    action: (
      <Button variant="ghost" size="sm" onClick={() => setViewing(b)}>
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
          <Button variant="outline" onClick={() => setViewing(prior)}>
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
