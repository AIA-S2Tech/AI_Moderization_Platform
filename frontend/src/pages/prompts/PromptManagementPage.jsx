// Screen B: Prompt Management & Editor (S2-61).
// Route /methodology/prompts/:familyId (opened from the Prompt Library).
// Prompt Management Conceptual Screens, screen 2: family header, the full prompt
// text in the PromptEditor, the VersionHistoryList beside it and the version details.
//   Draft               – editable: Save draft and Record review.
//   Published / Retired – read-only.
//   Create new version  – new Draft copied from a retained (Published / Retired) parent.
//   Publish – central methodology owners only. Retire / Set as default (S2-62).
// The mappings panel shows where the prompt is used (S2-62).
// Data comes from services/prompt.service.js (mock now, APIs next sprint).

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Box, Flex, Grid, Skeleton, Text, Textarea, useDisclosure } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import Card from "../../components/common/Card";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import EmptyState from "../../components/common/EmptyState";
import FormField, { FIELD_STYLES } from "../../components/common/FormField";
import Modal from "../../components/common/Modal";
import Select from "../../components/common/Select";
import { useAppToast } from "../../components/common/Toast";
import PromptEditor from "../../components/prompts/PromptEditor";
import PromptMappingsPanel from "../../components/prompts/PromptMappingsPanel";
import PromptVersionFields from "../../components/prompts/PromptVersionFields";
import PublishVersionDialog from "../../components/prompts/PublishVersionDialog";
import RetireVersionDialog from "../../components/prompts/RetireVersionDialog";
import VersionHistoryList from "../../components/prompts/VersionHistoryList";
import {
  APPLICABILITY_LABELS,
  PROMPT_APPLICABILITY,
  PROMPT_LIFECYCLE,
  canPublishPrompts,
  isEditableVersion,
} from "../../config/prompts";
import {
  createDraftVersion,
  getAffectedAssignments,
  getPromptFamily,
  getPromptMappings,
  publishPromptVersion,
  recordPromptReview,
  retirePromptVersion,
  savePromptDraft,
  setDefaultPromptVersion,
} from "../../services/prompt.service";
import { getProject } from "../../services/scope.service";

// The editable part of a version.
const toForm = (version) => ({
  text: version?.text || "",
  changeRationale: version?.changeRationale || "",
  applicability: version?.applicability || PROMPT_APPLICABILITY.STANDARD,
  projectIds: version?.projectIds || [],
});

const isSameForm = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};

// Signed-in user's name – author of a new version.
const getAuthor = () => {
  const user = getStoredUser();
  return [user?.profile?.first_name, user?.profile?.last_name].filter(Boolean).join(" ") || user?.email || "";
};

const PromptManagementPage = () => {
  const { familyId } = useParams();
  const toast = useAppToast();
  const [family, setFamily] = useState(null);
  const [projects, setProjects] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(toForm(null));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(""); // "save" | "review" | "create" | "publish" | "retire" | "default"
  const [reviewNotes, setReviewNotes] = useState("");
  const [parentId, setParentId] = useState("");
  const [discardAction, setDiscardAction] = useState(null); // runs after "Discard changes"
  const [affected, setAffected] = useState([]); // assignments listed in the Retire dialog
  const reviewDialog = useDisclosure();
  const createDialog = useDisclosure();
  const publishDialog = useDisclosure();
  const retireDialog = useDisclosure();

  const openVersion = useCallback((version) => {
    setSelectedId(version?.id || null);
    setForm(toForm(version));
    setErrors({});
  }, []);

  const load = useCallback(() => {
    let active = true;
    setFamily(null);
    setLoadError("");
    Promise.all([getPromptFamily(familyId), getProject(), getPromptMappings()])
      .then(([data, project, allMappings]) => {
        if (!active) return;
        setFamily(data);
        setProjects([project]);
        setMappings(allMappings);
        openVersion(data.versions[0]); // newest version
      })
      .catch((e) => active && setLoadError(e.message));
    return () => {
      active = false;
    };
  }, [familyId, openVersion]);

  useEffect(() => load(), [load]);

  if (loadError) {
    return (
      <Card>
        <EmptyState
          icon={FiAlertCircle}
          title="Could not load the prompt"
          message={loadError}
          actionLabel="Try again"
          onAction={load}
        />
      </Card>
    );
  }

  if (!family) return <Skeleton h="480px" borderRadius="xl" />;

  const version = family.versions.find((v) => v.id === selectedId) || family.versions[0];
  const parent = family.versions.find((v) => v.id === version.parentVersionId);
  const readOnly = !isEditableVersion(version);
  const isDirty = !readOnly && !isSameForm(form, toForm(version));
  const canPublish = canPublishPrompts(getStoredUser());
  const isPublished = version.status === PROMPT_LIFECYCLE.PUBLISHED;
  const canBeDefault =
    isPublished &&
    version.applicability === PROMPT_APPLICABILITY.STANDARD &&
    version.id !== family.defaultVersionId;
  // A Draft can still change, so it is never a parent.
  const retained = family.versions.filter((v) => !isEditableVersion(v));

  const changeForm = (changes) => {
    setForm((f) => ({ ...f, ...changes }));
    setErrors({});
  };

  // Put a changed version back into the family without touching unsaved edits.
  const replaceVersion = (updated) =>
    setFamily((f) => ({ ...f, versions: f.versions.map((v) => (v.id === updated.id ? updated : v)) }));

  // Runs the action now, or after the user agrees to lose unsaved changes.
  const guardUnsaved = (action) => {
    if (busy) return;
    if (isDirty) setDiscardAction(() => action);
    else action();
  };

  const run = async (name, action) => {
    setBusy(name);
    try {
      await action();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy("");
    }
  };

  const saveDraft = () => {
    if (form.applicability === PROMPT_APPLICABILITY.PROJECT_RESTRICTED && form.projectIds.length === 0) {
      setErrors({ projectIds: "Select the project" });
      return;
    }
    run("save", async () => {
      replaceVersion(await savePromptDraft(version.id, form));
      toast.success(`${version.version} draft saved`);
    });
  };

  const openReview = () => {
    setReviewNotes(version.reviewNotes || "");
    reviewDialog.onOpen();
  };

  const saveReview = () =>
    run("review", async () => {
      const updated = await recordPromptReview(version.id, reviewNotes.trim());
      replaceVersion(updated);
      reviewDialog.onClose();
      toast.success("Review recorded");
    });

  const openCreate = () => {
    setParentId((retained.find((v) => v.id === version.id) || retained[0]).id);
    createDialog.onOpen();
  };

  const createVersion = () =>
    run("create", async () => {
      const draft = await createDraftVersion(parentId, { author: getAuthor() });
      setFamily(await getPromptFamily(familyId));
      openVersion(draft);
      createDialog.onClose();
      toast.success(`${draft.version} draft created`);
    });

  const publish = (details) =>
    run("publish", async () => {
      const published = await publishPromptVersion(version.id, details);
      setFamily(await getPromptFamily(familyId));
      openVersion(published);
      publishDialog.onClose();
      toast.success(`${published.version} published`);
    });

  const openRetire = () =>
    run("retire", async () => {
      setAffected(await getAffectedAssignments(version.id));
      retireDialog.onOpen();
    });

  const retire = (details) =>
    run("retire", async () => {
      const retired = await retirePromptVersion(version.id, details);
      setFamily(await getPromptFamily(familyId));
      retireDialog.onClose();
      toast.success(`${retired.version} retired`);
    });

  const setAsDefault = () =>
    run("default", async () => {
      await setDefaultPromptVersion(familyId, version.id);
      setFamily(await getPromptFamily(familyId));
      toast.success(`${version.version} is now the default`);
    });

  return (
    <Box>
      <PageHeader
        title={family.title}
        subtitle={family.purpose}
        mb={3}
        actions={
          <Button
            variant="outline"
            onClick={() => guardUnsaved(openCreate)}
            isDisabled={retained.length === 0 || Boolean(busy)}
            title={retained.length === 0 ? "Publish a version first – a new version starts from a published one" : undefined}
          >
            Create new version
          </Button>
        }
      />

      <Box mb={6}>
        <Flex columnGap={6} rowGap={1} wrap="wrap" fontSize="sm" fontWeight="bold" color="text.primary">
          <Text>
            Version: {version.version} ({version.status})
          </Text>
          <Text>Parent: {parent?.version || "None"}</Text>
          <Text>Applicability: {APPLICABILITY_LABELS[version.applicability] || version.applicability}</Text>
        </Flex>
        <Text fontSize="sm" color="text.secondary" mt={1}>
          Mapped action: {family.mappedActions.map((a) => a.label).join(", ") || "None"} |{" "}
          {family.workspace || "All workspaces"} / {family.tierLabel}
        </Text>
        <Text fontSize="sm" color="text.secondary" mt={1}>
          Prompt ID: {family.id} | Type: {family.type} | Owner: {family.owner}
        </Text>
      </Box>

      <Grid templateColumns={{ base: "minmax(0, 1fr)", lg: "minmax(0, 2.5fr) minmax(0, 1fr)" }} gap={6} alignItems="stretch">
        <PromptEditor
          value={form.text}
          savedValue={version.text || ""}
          onChange={(text) => changeForm({ text })}
          readOnly={readOnly}
          canCopy
          exportName={`${version.id}.txt`}
        />
        <VersionHistoryList
          versions={family.versions}
          selectedId={version.id}
          defaultVersionId={family.defaultVersionId}
          onSelect={(v) => v.id !== version.id && guardUnsaved(() => openVersion(v))}
        />
      </Grid>

      <PromptVersionFields
        value={form}
        onChange={changeForm}
        errors={errors}
        projects={projects}
        version={version}
        readOnly={readOnly}
      />

      <Flex align="center" wrap="wrap" gap={3} mt={6}>
        {!readOnly && (
          <>
            <Button onClick={saveDraft} isLoading={busy === "save"} loadingText="Saving…" isDisabled={!isDirty || Boolean(busy)}>
              Save draft
            </Button>
            <Button variant="outline" onClick={openReview} isDisabled={Boolean(busy)}>
              Record review
            </Button>
            {canPublish && (
              <Button
                variant="outline"
                onClick={publishDialog.onOpen}
                isDisabled={isDirty || !version.text?.trim() || Boolean(busy)}
                title={isDirty ? "Save the draft first" : undefined}
              >
                Publish version
              </Button>
            )}
          </>
        )}
        {canBeDefault && (
          <Button variant="outline" onClick={setAsDefault} isLoading={busy === "default"} isDisabled={Boolean(busy)}>
            Set as default
          </Button>
        )}
        {isPublished && (
          <Button variant="outline" tone="red" onClick={openRetire} isDisabled={Boolean(busy)}>
            Retire version
          </Button>
        )}
        <Text fontSize="sm" color="text.secondary">
          Published versions open read-only; create a new version to edit.
        </Text>
      </Flex>

      <PromptMappingsPanel mappings={mappings} familyId={family.id} />

      {publishDialog.isOpen && (
        <PublishVersionDialog
          version={version}
          parentLabel={parent?.version}
          onClose={publishDialog.onClose}
          onPublish={publish}
          isSaving={busy === "publish"}
        />
      )}

      {retireDialog.isOpen && (
        <RetireVersionDialog
          version={version}
          assignments={affected}
          projects={projects}
          onClose={retireDialog.onClose}
          onRetire={retire}
          isSaving={busy === "retire"}
        />
      )}

      <Modal
        isOpen={reviewDialog.isOpen}
        onClose={reviewDialog.onClose}
        title={`Record review – ${version.version}`}
        footer={
          <>
            <Button variant="outline" onClick={reviewDialog.onClose}>
              Cancel
            </Button>
            <Button onClick={saveReview} isLoading={busy === "review"} loadingText="Saving…" isDisabled={!reviewNotes.trim()}>
              Record review
            </Button>
          </>
        }
      >
        <FormField label="Review / validation notes" isRequired>
          <Textarea value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} rows={5} {...FIELD_STYLES} />
        </FormField>
      </Modal>

      <Modal
        isOpen={createDialog.isOpen}
        onClose={createDialog.onClose}
        title="Create new version"
        footer={
          <>
            <Button variant="outline" onClick={createDialog.onClose}>
              Cancel
            </Button>
            <Button onClick={createVersion} isLoading={busy === "create"} loadingText="Creating…">
              Create draft
            </Button>
          </>
        }
      >
        <Select
          label="Parent version"
          isRequired
          options={retained.map((v) => ({ value: v.id, label: `${v.version} (${v.status})` }))}
          value={parentId}
          onChange={setParentId}
          helpText="The new draft starts as a copy of this version. The parent is not changed."
        />
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(discardAction)}
        onClose={() => setDiscardAction(null)}
        onConfirm={() => {
          setForm(toForm(version));
          setErrors({});
          discardAction();
          setDiscardAction(null);
        }}
        title="Discard unsaved changes?"
        message={`Your changes to ${version.version} have not been saved.`}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
      />
    </Box>
  );
};

export default PromptManagementPage;
