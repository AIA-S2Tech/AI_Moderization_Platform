// Screen 1: New Project Setup – Create project, step 1 (S2-07).
// Route /projects/new (Projects › Create project). Project Scope concept, screen 1.
//
// Fields: Client, Project name, System / application, Methodology version (published
// only), Project lead (LEAD role) and Project status (always Draft here, read-only).
//   Save draft      – saves what is entered (needs the client and a project name) and stays here.
//   Configure scope – checks every field, saves, and opens step 2.
// Data comes from services/scope.service.js (projects & methodology APIs, S2-20): the
// first save creates the project as Draft, later saves update it.

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Flex, Icon, SimpleGrid, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FiArrowRight, FiInfo } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import TextInput from "../../components/common/TextInput";
import Select from "../../components/common/Select";
import StatusBadge from "../../components/common/StatusBadge";
import WizardStepper from "../../components/common/WizardStepper";
import { useAppToast } from "../../components/common/Toast";
import { PROJECT_SETUP_STEPS, getSetupStepPath } from "../../config/projectSetup";
import { DEFAULT_METHODOLOGY_VERSION } from "../../config/methodology";
import {
  getMethodologyVersions,
  getProjectLeads,
  getProjectSetupDraft,
  saveProjectSetupDraft,
} from "../../services/scope.service";

// Field ids – also used to move focus to the first field with an error.
const FIELD_IDS = {
  client: "project-client",
  name: "project-name",
  system: "project-system",
  methodologyVersion: "project-methodology-version",
  leadId: "project-lead",
};

const EMPTY_FORM = {
  client: "",
  name: "",
  system: "",
  methodologyVersion: "",
  leadId: "",
};

const REQUIRED_MESSAGES = {
  client: "Enter the client",
  name: "Enter a project name",
  system: "Enter the system or application",
  methodologyVersion: "Select a methodology version",
  leadId: "Select a project lead",
};

// Save draft needs the client and a name (the API needs both to create the project);
// Configure scope needs every field.
const validate = (form, fields) =>
  Object.fromEntries(
    fields
      .filter((key) => !String(form[key] || "").trim())
      .map((key) => [key, REQUIRED_MESSAGES[key]])
  );

const focusFirstError = (errors) => {
  const firstKey = Object.keys(FIELD_IDS).find((key) => errors[key]);
  if (firstKey) document.getElementById(FIELD_IDS[firstKey])?.focus();
};

const NextStepInfo = () => (
  <Flex
    gap={3}
    align="flex-start"
    p={4}
    bg="bg.navTint"
    border="1px solid"
    borderColor="border.navy"
    borderRadius="lg"
  >
    <Icon as={FiInfo} boxSize={5} color="navy.800" mt="1px" flexShrink={0} aria-hidden="true" />
    <Box>
      <Text fontWeight="semibold" color="text.primary">
        Next: configure the project scope
      </Text>
      <Text textStyle="body" color="text.secondary" mt={1}>
        Select applicable workspaces and deliverables before activating the project.
      </Text>
    </Box>
  </Flex>
);

const CreateProjectPage = () => {
  const navigate = useNavigate();
  const toast = useAppToast();

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [versionOptions, setVersionOptions] = useState([]);
  const [leadOptions, setLeadOptions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingAction, setSavingAction] = useState(null); // "draft" | "next" | null

  // Published methodology versions, project leads, and any draft saved earlier.
  useEffect(() => {
    let isMounted = true;
    Promise.all([getMethodologyVersions({ status: "Published" }), getProjectLeads(), getProjectSetupDraft()])
      .then(([versions, leads, draft]) => {
        if (!isMounted) return;
        setVersionOptions(versions.map((v) => ({ value: v.id, label: `${v.label} (${v.status.toLowerCase()})` })));
        setLeadOptions(leads.map((l) => ({ value: l.id, label: l.name })));
        const defaultVersion = versions.some((v) => v.id === DEFAULT_METHODOLOGY_VERSION)
          ? DEFAULT_METHODOLOGY_VERSION
          : "";
        setForm({
          ...EMPTY_FORM,
          methodologyVersion: defaultVersion,
          ...(draft && Object.fromEntries(Object.keys(EMPTY_FORM).map((k) => [k, draft[k] ?? ""]))),
        });
      })
      .catch(() => isMounted && toast.error("Could not load the project setup. Please try again."))
      .finally(() => isMounted && setIsLoading(false));
    return () => {
      isMounted = false;
    };
  }, [toast]);

  const setField = (key) => (value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const save = async (action) => {
    const fields = action === "draft" ? ["client", "name"] : Object.keys(REQUIRED_MESSAGES);
    const nextErrors = validate(form, fields);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      focusFirstError(nextErrors);
      return;
    }

    setSavingAction(action);
    try {
      const trimmed = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v).trim()]));
      await saveProjectSetupDraft(trimmed);
      if (action === "draft") {
        toast.success("Project saved as draft");
      } else {
        navigate(getSetupStepPath("scope"));
      }
    } catch (err) {
      // 4xx: the API says why (e.g. the methodology can't change once the scope is saved).
      toast.error(err?.status >= 400 && err?.status < 500 ? err.message : "Could not save the project. Please try again.");
    } finally {
      setSavingAction(null);
    }
  };

  const isSaving = savingAction !== null;

  return (
    <Stack spacing={6}>
      <PageHeader title="Create project" subtitle="Establish the project identity and initial methodology baseline." />

      <WizardStepper steps={PROJECT_SETUP_STEPS} currentStep="details" />

      <Card
        as="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save("next");
        }}
        aria-busy={isLoading}
      >
        {isLoading ? (
          <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={6} spacingY={5}>
            {Object.keys(EMPTY_FORM).concat("status").map((key) => (
              <Skeleton key={key} h="64px" borderRadius="md" />
            ))}
          </SimpleGrid>
        ) : (
          <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={6} spacingY={5}>
            <TextInput
              id={FIELD_IDS.client}
              label="Client"
              isRequired
              placeholder="e.g. State of Example"
              value={form.client}
              onChange={(e) => setField("client")(e.target.value)}
              error={errors.client}
            />
            <TextInput
              id={FIELD_IDS.name}
              label="Project name"
              isRequired
              placeholder="e.g. Eligibility Modernization"
              value={form.name}
              onChange={(e) => setField("name")(e.target.value)}
              error={errors.name}
            />
            <TextInput
              id={FIELD_IDS.system}
              label="System / application"
              isRequired
              placeholder="e.g. Eligibility Mainframe (ELIG)"
              value={form.system}
              onChange={(e) => setField("system")(e.target.value)}
              error={errors.system}
            />
            <Select
              id={FIELD_IDS.methodologyVersion}
              label="Methodology version"
              isRequired
              placeholder="Select methodology version"
              helpText="Only published versions can be used."
              options={versionOptions}
              value={form.methodologyVersion}
              onChange={setField("methodologyVersion")}
              error={errors.methodologyVersion}
            />
            <Select
              id={FIELD_IDS.leadId}
              label="Project lead"
              isRequired
              isSearchable
              placeholder="Select authorized project lead"
              options={leadOptions}
              value={form.leadId}
              onChange={setField("leadId")}
              error={errors.leadId}
            />
            {/* Always Draft while the project is being set up – it becomes Active on activation. */}
            <Box role="group" aria-labelledby="project-status-label">
              <Text id="project-status-label" fontSize="sm" fontWeight="semibold" color="text.primary" mb={1}>
                Project status
              </Text>
              <Flex h={10} align="center">
                <StatusBadge status="Draft" />
              </Flex>
              <Text textStyle="caption" mt={1}>
                Becomes Active when the scope is activated.
              </Text>
            </Box>
          </SimpleGrid>
        )}

        <Box mt={6}>
          <NextStepInfo />
        </Box>

        <Flex mt={6} gap={3} justify="flex-end" wrap="wrap">
          <Button
            variant="outline"
            onClick={() => save("draft")}
            isDisabled={isLoading || isSaving}
            isLoading={savingAction === "draft"}
            loadingText="Saving…"
          >
            Save draft
          </Button>
          <Button
            type="submit"
            rightIcon={<FiArrowRight />}
            isDisabled={isLoading || isSaving}
            isLoading={savingAction === "next"}
            loadingText="Saving…"
          >
            Configure scope
          </Button>
        </Flex>
      </Card>
    </Stack>
  );
};

export default CreateProjectPage;
