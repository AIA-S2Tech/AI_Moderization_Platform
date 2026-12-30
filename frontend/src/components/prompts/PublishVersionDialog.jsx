// PublishVersionDialog (S2-62) – publish a Draft. It becomes immutable and can be made
// the compatible default. Review notes are proportionate: an editorial change needs a
// short note, not a full experiment. Mount it only while open, so the form starts fresh.
//
// Props:
//   version     : the Draft
//   parentLabel : parent version, e.g. "v0.2"
//   onClose     : () => void
//   onPublish   : (details) => void – { changeRationale, reviewNotes, approver, effectiveDate, makeDefault }
//   isSaving    : loading state

import React, { useState } from "react";
import { Checkbox, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import Button from "../common/Button";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import TextInput from "../common/TextInput";
import { APPLICABILITY_LABELS, PROMPT_APPLICABILITY } from "../../config/prompts";
import { todayDate } from "../../utils/date";

const REQUIRED = {
  changeRationale: "Enter the change rationale",
  reviewNotes: "Enter the validation evidence or review notes",
  approver: "Enter the approver",
  effectiveDate: "Select the effective date",
};

const PublishVersionDialog = ({ version, parentLabel, onClose, onPublish, isSaving = false }) => {
  const [form, setForm] = useState({
    changeRationale: version.changeRationale || "",
    reviewNotes: version.reviewNotes || "",
    approver: "",
    effectiveDate: todayDate(),
    makeDefault: false,
  });
  const [errors, setErrors] = useState({});
  // A restricted version can't be the default for every project.
  const canBeDefault = version.applicability === PROMPT_APPLICABILITY.STANDARD;

  const change = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const publish = () => {
    const missing = Object.keys(REQUIRED).filter((key) => !form[key].trim());
    if (missing.length) {
      setErrors(Object.fromEntries(missing.map((key) => [key, REQUIRED[key]])));
      return;
    }
    onPublish({
      ...form,
      changeRationale: form.changeRationale.trim(),
      reviewNotes: form.reviewNotes.trim(),
      approver: form.approver.trim(),
    });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={`Publish ${version.version}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={publish} isLoading={isSaving} loadingText="Publishing…">
            Publish
          </Button>
        </>
      }
    >
      <Stack spacing={4}>
        <Text>
          A published version can no longer be edited. Existing project assignments do not change.
        </Text>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <TextInput label="Parent" value={parentLabel || "None"} isReadOnly />
          <TextInput label="Applicability" value={APPLICABILITY_LABELS[version.applicability]} isReadOnly />
        </SimpleGrid>
        <FormField label="Change rationale" isRequired error={errors.changeRationale}>
          <Textarea
            value={form.changeRationale}
            onChange={(e) => change("changeRationale", e.target.value)}
            rows={3}
            {...FIELD_STYLES}
          />
        </FormField>
        <FormField
          label="Validation evidence / review notes"
          isRequired
          helpText="A short note is enough for an editorial change."
          error={errors.reviewNotes}
        >
          <Textarea
            value={form.reviewNotes}
            onChange={(e) => change("reviewNotes", e.target.value)}
            rows={3}
            {...FIELD_STYLES}
          />
        </FormField>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <TextInput
            label="Approver"
            isRequired
            value={form.approver}
            onChange={(e) => change("approver", e.target.value)}
            error={errors.approver}
          />
          <TextInput
            label="Effective date"
            isRequired
            type="date"
            value={form.effectiveDate}
            onChange={(e) => change("effectiveDate", e.target.value)}
            error={errors.effectiveDate}
          />
        </SimpleGrid>
        {canBeDefault && (
          <Checkbox isChecked={form.makeDefault} onChange={(e) => change("makeDefault", e.target.checked)}>
            <Text as="span" fontSize="sm" color="text.primary">
              Set as the compatible default
            </Text>
          </Checkbox>
        )}
      </Stack>
    </Modal>
  );
};

export default PublishVersionDialog;
