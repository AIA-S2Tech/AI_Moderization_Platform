// NewPromptFamilyModal (S2-60).
// "+ New prompt family" on the Prompt Library (Screen 1), for authorized prompt authors.
// Stable identity of the family – name, purpose, type, owner, workspace and tier
// (Functional Design Principles). Create → prompt.service createPromptFamily → the
// family gets its stable ID and an empty first Draft v0.1 → onCreated(family), which
// opens it in the editor (Screen 2) to paste the full prompt text.
//
// Props:
//   isOpen    : show the dialog
//   onClose   : close without creating
//   onCreated : (family) => void – the new library row, e.g. { id: "PRM-LD-004", … }
//
// Example:
//   <NewPromptFamilyModal isOpen={isOpen} onClose={onClose} onCreated={(f) => navigate(familyPath(f.id))} />

import React, { useEffect, useState } from "react";
import { SimpleGrid, Text, Textarea } from "@chakra-ui/react";
import Modal from "../common/Modal";
import Button from "../common/Button";
import FormField from "../common/FormField";
import TextInput from "../common/TextInput";
import Select from "../common/Select";
import { useAppToast } from "../common/Toast";
import { WORKSPACE_ROUTES } from "../../config/routes";
import { PROMPT_TIERS, PROMPT_TYPES } from "../../config/prompts";
import { createPromptFamily } from "../../services/prompt.service";

const FORM_ID = "new-prompt-family-form";
const COMMON = "common"; // Select value for a prompt used across workspaces (capability null)
const ACTIVE_TIERS = PROMPT_TIERS.filter((t) => t.active);

const EMPTY_FORM = {
  name: "",
  purpose: "",
  type: "",
  owner: "S2Tech Methodology", // central ownership by default
  capability: "",
  tier: String(ACTIVE_TIERS[0]?.id || 1),
};

const WORKSPACE_OPTIONS = [
  ...WORKSPACE_ROUTES.map((w) => ({ value: w.key, label: `${w.step}. ${w.label}` })),
  { value: COMMON, label: "Common – all workspaces" },
];

const validate = (form) => {
  const errors = {};
  if (!form.name.trim()) errors.name = "Enter the prompt family name";
  if (!form.purpose.trim()) errors.purpose = "Enter the purpose";
  if (!form.type) errors.type = "Select a type";
  if (!form.owner.trim()) errors.owner = "Enter the owner";
  if (!form.capability) errors.capability = "Select a workspace";
  return errors;
};

const NewPromptFamilyModal = ({ isOpen, onClose, onCreated }) => {
  const toast = useAppToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  // Start with an empty form every time the dialog opens.
  useEffect(() => {
    if (isOpen) {
      setForm(EMPTY_FORM);
      setErrors({});
    }
  }, [isOpen]);

  const setField = (key) => (value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = validate(form);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    try {
      const family = await createPromptFamily({
        ...form,
        capability: form.capability === COMMON ? null : form.capability,
      });
      toast.success(`${family.id} created – draft ${family.latestVersion} is ready for the prompt text`);
      onCreated?.(family);
      onClose();
    } catch (err) {
      // Duplicate name: show it on the field; anything else as a toast.
      if (/already exists/.test(err?.message || "")) setErrors({ name: err.message });
      else toast.error("Could not create the prompt family. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title="New prompt family"
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} isLoading={isSaving} loadingText="Creating…">
            Create family
          </Button>
        </>
      }
    >
      <Text fontSize="sm" color="text.secondary" mb={4}>
        The family gets a stable prompt ID (e.g. PRM-LD-004) and an empty first draft, v0.1. You paste the
        full prompt text in the editor next.
      </Text>

      <SimpleGrid as="form" id={FORM_ID} noValidate onSubmit={handleSubmit} columns={{ base: 1, md: 2 }} spacing={4}>
        <TextInput
          label="Prompt family name"
          isRequired
          value={form.name}
          onChange={(e) => setField("name")(e.target.value)}
          error={errors.name}
          placeholder="e.g. Interface Inventory"
          maxLength={120}
          autoFocus
          fieldProps={{ gridColumn: { md: "span 2" } }}
        />

        <FormField label="Purpose" isRequired error={errors.purpose} gridColumn={{ md: "span 2" }}>
          <Textarea
            value={form.purpose}
            onChange={(e) => setField("purpose")(e.target.value)}
            placeholder="What the prompt produces and for whom"
            maxLength={300}
            rows={3}
            borderColor="border.default"
          />
        </FormField>

        <Select
          label="Workspace"
          isRequired
          placeholder="Select workspace"
          options={WORKSPACE_OPTIONS}
          value={form.capability}
          onChange={setField("capability")}
          error={errors.capability}
        />

        <Select
          label="Type"
          isRequired
          placeholder="Select type"
          options={PROMPT_TYPES}
          value={form.type}
          onChange={setField("type")}
          error={errors.type}
        />

        <TextInput
          label="Owner"
          isRequired
          value={form.owner}
          onChange={(e) => setField("owner")(e.target.value)}
          error={errors.owner}
          maxLength={80}
        />

        <Select
          label="Tier"
          isRequired
          options={ACTIVE_TIERS.map((t) => ({ value: String(t.id), label: t.label }))}
          value={form.tier}
          onChange={setField("tier")}
          helpText="Tier-1 is implemented first."
        />
      </SimpleGrid>
    </Modal>
  );
};

export default NewPromptFamilyModal;
