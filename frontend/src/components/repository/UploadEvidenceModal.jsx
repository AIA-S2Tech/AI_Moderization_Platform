// Upload & Categorize Evidence – Screen 2 (T-62, Evidence Repository v1.0 since S3-06, Evidence p2).
// Accepts one file, a batch of related documents or one ZIP package as ONE evidence item,
// or a new version of an existing item. Upload does not authorize AI use: the item is saved
// as Pending Review. After saving, the server's security / processing results are shown
// (quarantined file, processing failure) – never hidden.
//
// Props:
//   isOpen, onClose
//   onUploaded : (record) => void – after a save, e.g. reload the list
//
// e.g. <UploadEvidenceModal isOpen={isOpen} onClose={onClose} onUploaded={reloadList} />

import React, { useEffect, useMemo, useState } from "react";
import { Box, Flex, Icon, Radio, RadioGroup, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import { FiAlertTriangle, FiInfo } from "react-icons/fi";
import Button from "../common/Button";
import FileUpload from "../common/FileUpload";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import Select from "../common/Select";
import TextInput from "../common/TextInput";
import { useAppToast } from "../common/Toast";
import {
  EVIDENCE_CATEGORIES,
  EVIDENCE_UPLOAD,
  INGESTION_STATUS,
  SECURITY_STATUS,
} from "../../config/evidence";
import { listEvidence, uploadEvidence } from "../../services/evidence.service";

const FORM_ID = "upload-evidence-form";
const MODE = { NEW: "new", VERSION: "version" };
const EMPTY_FORM = { parentId: "", name: "", category: "", provenance: "", version: "", limitations: "" };

// Server results of the new version that need the user's attention.
const getUploadIssues = (record) => {
  const current = (record.versions || []).find((v) => v.isCurrent) || {};
  const failed = (current.files || []).filter((f) => f.extractionStatus === "FAILED");
  const issues = [];
  if (current.securityStatus === SECURITY_STATUS.QUARANTINED) {
    issues.push("The security scan quarantined this upload. It cannot be used until it is replaced with a safe file.");
  }
  if (current.ingestionStatus === INGESTION_STATUS.FAILED) {
    issues.push("The upload could not be processed. Replace it with a readable file.");
  } else if (current.ingestionStatus === INGESTION_STATUS.PARTIAL) {
    issues.push(`Some files could not be processed: ${failed.map((f) => f.path).join(", ")}.`);
  }
  return issues;
};

const Note = ({ icon, tone = "info", children }) => (
  <Flex
    gap={2}
    align="flex-start"
    p={3}
    borderRadius="md"
    border="1px solid"
    bg={`status.${tone}.bg`}
    borderColor={`status.${tone}.border`}
    color="text.primary"
    fontSize="sm"
  >
    <Icon as={icon} mt="2px" color={`status.${tone}.fg`} aria-hidden="true" />
    <Box>{children}</Box>
  </Flex>
);

const UploadEvidenceModal = ({ isOpen, onClose, onUploaded }) => {
  const toast = useAppToast();
  const [mode, setMode] = useState(MODE.NEW);
  const [items, setItems] = useState([]);
  const [files, setFiles] = useState([]);
  const [progress, setProgress] = useState({});
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  // Saved, but the server reported problems → shown here instead of closing.
  const [result, setResult] = useState(null);

  // Start empty every time the pop-up opens; load the items a new version can belong to.
  useEffect(() => {
    if (!isOpen) return;
    setMode(MODE.NEW);
    setFiles([]);
    setProgress({});
    setForm(EMPTY_FORM);
    setErrors({});
    setSaveError("");
    setResult(null);
    listEvidence()
      .then(setItems)
      .catch(() => setItems([]));
  }, [isOpen]);

  const itemOptions = useMemo(
    () => items.map((i) => ({ value: String(i.id), label: `${i.displayId} ${i.name} (v${i.version})` })),
    [items]
  );

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  // A new version starts from the item's details; only the files and the version change.
  const pickParent = (parentId) => {
    const parent = items.find((i) => String(i.id) === parentId);
    setForm((prev) => ({
      ...prev,
      parentId,
      name: parent ? parent.name : prev.name,
      category: parent ? parent.categoryCode : prev.category,
    }));
    setErrors((prev) => ({ ...prev, parentId: undefined, name: undefined, category: undefined }));
  };

  const changeMode = (next) => {
    setMode(next);
    setForm(EMPTY_FORM);
    setErrors({});
  };

  const validate = () => {
    const next = {};
    if (!files.length) next.files = "Choose files or a ZIP package";
    if (mode === MODE.VERSION && !form.parentId) next.parentId = "Select the evidence item";
    if (!form.name.trim()) next.name = "Enter an evidence name";
    if (!form.category) next.category = "Select a category";
    if (!form.version.trim()) next.version = "Enter a version";
    const parent = items.find((i) => String(i.id) === form.parentId);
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
    const setAll = (percent) => setProgress(Object.fromEntries(files.map((f) => [f.name, percent])));
    try {
      const record = await uploadEvidence(
        {
          files,
          parentId: mode === MODE.VERSION ? Number(form.parentId) : undefined,
          name: form.name.trim(),
          category: form.category,
          provenance: form.provenance.trim(),
          version: form.version.trim(),
          limitations: form.limitations.trim(),
        },
        { onProgress: setAll }
      );
      onUploaded?.(record);
      const issues = getUploadIssues(record);
      if (issues.length) {
        setResult({ record, issues });
      } else {
        toast.success(`${record.displayId} v${record.version} saved as Pending Review`);
        onClose();
      }
    } catch (err) {
      setAll(0);
      setSaveError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const footer = result ? (
    <Button onClick={onClose}>Close</Button>
  ) : (
    <>
      <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
        Cancel
      </Button>
      <Button type="submit" form={FORM_ID} isLoading={isSaving} loadingText="Saving…">
        Save upload
      </Button>
    </>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Upload evidence" size="3xl" footer={footer}>
      {result ? (
        <Stack spacing={3}>
          <Text color="text.primary">
            <strong>
              {result.record.displayId} v{result.record.version}
            </strong>{" "}
            was saved as Pending Review, but the server reported:
          </Text>
          <Note icon={FiAlertTriangle} tone="warning">
            <Stack as="ul" spacing={1} pl={4}>
              {result.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </Stack>
          </Note>
        </Stack>
      ) : (
        <Stack as="form" id={FORM_ID} noValidate onSubmit={handleSubmit} spacing={4}>
          <Note icon={FiInfo}>{EVIDENCE_UPLOAD.rule}</Note>

          <RadioGroup value={mode} onChange={changeMode}>
            <Stack direction={{ base: "column", md: "row" }} spacing={6}>
              <Radio value={MODE.NEW}>New evidence item</Radio>
              <Radio value={MODE.VERSION}>New version of an existing item</Radio>
            </Stack>
          </RadioGroup>

          {mode === MODE.VERSION && (
            <Select
              label="Evidence item"
              isRequired
              isSearchable
              placeholder="Select the item this version belongs to"
              options={itemOptions}
              value={form.parentId}
              onChange={pickParent}
              error={errors.parentId}
            />
          )}

          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <Box>
              <FileUpload
                title={EVIDENCE_UPLOAD.dropTitle}
                hint={EVIDENCE_UPLOAD.dropHint}
                zipAlone
                onFilesChange={(next) => {
                  setFiles(next);
                  setErrors((prev) => ({ ...prev, files: undefined }));
                }}
                progress={progress}
              />
              {errors.files && (
                <Text role="alert" fontSize="sm" color="text.alert" mt={1}>
                  {errors.files}
                </Text>
              )}
            </Box>
            <Stack spacing={4}>
              <TextInput
                label="Evidence name"
                isRequired
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                error={errors.name}
                placeholder="e.g. Provider Enrollment source package"
              />
              <Select
                label="Category"
                isRequired
                placeholder="Select category"
                options={EVIDENCE_CATEGORIES}
                value={form.category}
                onChange={(value) => setField("category", value)}
                error={errors.category}
              />
            </Stack>
            <TextInput
              label="Source / provenance"
              value={form.provenance}
              onChange={(e) => setField("provenance", e.target.value)}
              placeholder="e.g. S2Tech - synthetic test system"
            />
            <TextInput
              label="Version"
              isRequired
              value={form.version}
              onChange={(e) => setField("version", e.target.value)}
              error={errors.version}
              placeholder="e.g. 1.0"
            />
          </SimpleGrid>

          <FormField label="Description / known limitations">
            <Textarea
              {...FIELD_STYLES}
              rows={3}
              value={form.limitations}
              onChange={(e) => setField("limitations", e.target.value)}
              placeholder="e.g. Synthetic system; completeness not established."
            />
          </FormField>

          <Text textStyle="caption">{EVIDENCE_UPLOAD.recordNote}</Text>

          {saveError && (
            <Note icon={FiAlertTriangle} tone="danger">
              <span role="alert">Upload failed: {saveError}</span>
            </Note>
          )}
        </Stack>
      )}
    </Modal>
  );
};

export default UploadEvidenceModal;
