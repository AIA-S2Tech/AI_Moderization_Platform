// Upload artifact dialog (S3-36, Artifact p1-p2).
// One file, artifact name, workspace, optional deliverable and version – either a new
// artifact or a new version of an existing one (its parent). The original of every earlier
// version is kept. Author and date are recorded automatically; known provenance is never
// filled in by hand here.
// Revise flow (S3-47): a new version also records its origin – controlled revision or manual
// upload. Its parent is the artifact's current version; it starts In Review again.
//
// Props:
//   isOpen, onClose : modal state
//   onUploaded      : optional (row) => void after a successful upload, e.g. reload the list
//   parentId        : optional artifact id – opens as "New version" of that artifact (Details page)
//
// e.g. <UploadArtifactModal isOpen={upload.isOpen} onClose={upload.onClose} onUploaded={reload} />

import React, { useEffect, useMemo, useState } from "react";
import { Box, Radio, RadioGroup, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import Button from "../common/Button";
import FileUpload from "../common/FileUpload";
import Modal from "../common/Modal";
import Select from "../common/Select";
import TextInput from "../common/TextInput";
import { useAppToast } from "../common/Toast";
import { NEW_VERSION_ORIGINS, VERSION_ORIGIN_LABELS } from "../../config/artifacts";
import { DELIVERABLES } from "../../config/methodology";
import { CAPABILITY_OPTIONS } from "../../config/repositories";
import { listArtifacts, uploadArtifact } from "../../services/artifact.service";

const FORM_ID = "upload-artifact-form";
const MODE = { NEW: "new", VERSION: "version" };
const EMPTY_FORM = { parentId: "", name: "", workspace: "", deliverable: "", version: "", origin: "" };
const ORIGIN_OPTIONS = NEW_VERSION_ORIGINS.map((value) => ({ value, label: VERSION_ORIGIN_LABELS[value] }));

// Form for a new version of `parent` (name, workspace and deliverable come from it).
const versionFormOf = (parent) => ({
  ...EMPTY_FORM,
  parentId: String(parent.id),
  name: parent.name,
  workspace: parent.workspaceKey,
  deliverable: parent.deliverableId || "",
});

const UploadArtifactModal = ({ isOpen, onClose, onUploaded, parentId }) => {
  const toast = useAppToast();
  const [mode, setMode] = useState(MODE.NEW);
  const [artifacts, setArtifacts] = useState([]);
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode(MODE.NEW);
    setFiles([]);
    setForm(EMPTY_FORM);
    setErrors({});
    setSaveError("");
    listArtifacts()
      .then((rows) => {
        setArtifacts(rows);
        const parent = parentId && rows.find((a) => a.id === Number(parentId));
        if (parent) {
          setMode(MODE.VERSION);
          setForm(versionFormOf(parent));
        }
      })
      .catch(() => setArtifacts([]));
  }, [isOpen, parentId]);

  const parentOptions = useMemo(
    () => artifacts.map((a) => ({ value: String(a.id), label: `${a.displayId} ${a.name} (v${a.version})` })),
    [artifacts]
  );

  // Only the deliverables of the chosen workspace.
  const deliverableOptions = useMemo(
    () => DELIVERABLES.filter((d) => d.capability === form.workspace).map((d) => ({ value: d.id, label: d.name })),
    [form.workspace]
  );

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  // A new version belongs to the same workspace and deliverable as its parent.
  const pickParent = (id) => {
    const parent = artifacts.find((a) => String(a.id) === id);
    setForm((prev) =>
      parent ? { ...versionFormOf(parent), version: prev.version, origin: prev.origin } : { ...prev, parentId: id }
    );
    setErrors((prev) => ({ ...prev, parentId: undefined, name: undefined, workspace: undefined }));
  };

  const changeMode = (next) => {
    setMode(next);
    setForm(EMPTY_FORM);
    setErrors({});
  };

  const validate = () => {
    const next = {};
    if (!files.length) next.files = "Choose a file";
    else if (files.length > 1) next.files = "Choose one file – each artifact version is one file";
    if (mode === MODE.VERSION && !form.parentId) next.parentId = "Select the artifact";
    if (mode === MODE.VERSION && !form.origin) next.origin = "Select the origin";
    if (!form.name.trim()) next.name = "Enter an artifact name";
    if (!form.workspace) next.workspace = "Select a workspace";
    if (!form.version.trim()) next.version = "Enter a version";
    const parent = artifacts.find((a) => String(a.id) === form.parentId);
    if (mode === MODE.VERSION && parent && form.version.trim() === parent.version) {
      next.version = `Version ${parent.version} already exists – enter a new version`;
    }
    return next;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setIsSaving(true);
    setSaveError("");
    try {
      const saved = await uploadArtifact({
        file: files[0],
        parentId: mode === MODE.VERSION ? Number(form.parentId) : undefined,
        name: form.name.trim(),
        workspace: form.workspace,
        deliverable: form.deliverable || undefined,
        version: form.version.trim(),
        origin: mode === MODE.VERSION ? form.origin : undefined,
      });
      toast.success(`${saved.displayId} v${saved.version} uploaded`);
      onUploaded?.(saved);
      onClose();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const isVersion = mode === MODE.VERSION;

  const footer = (
    <>
      <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
        Cancel
      </Button>
      <Button type="submit" form={FORM_ID} isLoading={isSaving} loadingText="Uploading…">
        Upload artifact
      </Button>
    </>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Upload artifact" size="3xl" footer={footer}>
      <Stack as="form" id={FORM_ID} noValidate onSubmit={handleSubmit} spacing={4}>
        <RadioGroup value={mode} onChange={changeMode}>
          <Stack direction={{ base: "column", md: "row" }} spacing={6}>
            <Radio value={MODE.NEW}>New artifact</Radio>
            <Radio value={MODE.VERSION}>New version of an existing artifact</Radio>
          </Stack>
        </RadioGroup>

        {isVersion && (
          <Select
            label="Parent artifact"
            isRequired
            isSearchable
            placeholder="Select the artifact this version belongs to"
            options={parentOptions}
            value={form.parentId}
            onChange={pickParent}
            error={errors.parentId}
          />
        )}

        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <Box>
            <FileUpload
              onFilesChange={(next) => {
                setFiles(next);
                setErrors((prev) => ({ ...prev, files: undefined }));
              }}
            />
            {errors.files && (
              <Text role="alert" fontSize="sm" color="text.alert" mt={1}>
                {errors.files}
              </Text>
            )}
          </Box>
          <Stack spacing={4}>
            <TextInput
              label="Artifact name"
              isRequired
              isReadOnly={isVersion} // a new version keeps the artifact's name
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
              error={errors.name}
              placeholder="e.g. System Overview"
            />
            <Select
              label="Workspace"
              isRequired
              isReadOnly={isVersion}
              placeholder="Select workspace"
              options={CAPABILITY_OPTIONS}
              value={form.workspace}
              onChange={(value) => {
                setField("workspace", value);
                setField("deliverable", ""); // deliverables belong to one workspace
              }}
              error={errors.workspace}
            />
            <Select
              label="Deliverable (optional)"
              isReadOnly={isVersion}
              isDisabled={!isVersion && !form.workspace}
              placeholder={form.workspace || isVersion ? "No deliverable" : "Select a workspace first"}
              options={deliverableOptions}
              value={form.deliverable}
              onChange={(value) => setField("deliverable", value)}
            />
            <TextInput
              label="Version"
              isRequired
              value={form.version}
              onChange={(e) => setField("version", e.target.value)}
              error={errors.version}
              placeholder="e.g. 1.0"
            />
            {isVersion && (
              <Select
                label="Origin"
                isRequired
                placeholder="How was this version made?"
                options={ORIGIN_OPTIONS}
                value={form.origin}
                onChange={(value) => setField("origin", value)}
                error={errors.origin}
              />
            )}
          </Stack>
        </SimpleGrid>

        {saveError && (
          <Text role="alert" fontSize="sm" color="text.alert">
            Upload failed: {saveError}
          </Text>
        )}
      </Stack>
    </Modal>
  );
};

export default UploadArtifactModal;
