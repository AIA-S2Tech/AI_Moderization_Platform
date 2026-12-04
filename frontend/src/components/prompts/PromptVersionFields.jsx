// PromptVersionFields (S2-61) – change rationale, applicability (with a project picker
// for Project-restricted) and the snapshot frozen for tests. Read-only for Published
// and Retired versions.
//
// Props:
//   value    : { changeRationale, applicability, projectIds }
//   onChange : (changes) => void – only the changed fields
//   errors   : { projectIds? }
//   projects : [{ id, name }] for the project picker
//   version  : the open version (testSnapshot is shown)
//   readOnly : true for Published / Retired versions

import React from "react";
import { SimpleGrid, Text, Textarea } from "@chakra-ui/react";
import SectionCard from "../common/SectionCard";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Select from "../common/Select";
import { APPLICABILITY_LABELS, PROMPT_APPLICABILITY } from "../../config/prompts";
import { formatDateMedium } from "../../utils/date";

const APPLICABILITY_OPTIONS = Object.values(PROMPT_APPLICABILITY).map((value) => ({
  value,
  label: APPLICABILITY_LABELS[value],
}));

const PromptVersionFields = ({ value, onChange, errors = {}, projects = [], version, readOnly = false }) => {
  const snapshot = version.testSnapshot;

  return (
    <SectionCard title={`Version details – ${version.version}`} mt={6}>
      <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={6}>
        <FormField label="Change rationale" isReadOnly={readOnly}>
          <Textarea
            value={value.changeRationale}
            onChange={(e) => onChange({ changeRationale: e.target.value })}
            placeholder="What changed and why"
            rows={4}
            fontSize="sm"
            {...FIELD_STYLES}
          />
        </FormField>

        <SimpleGrid columns={1} spacing={4} alignContent="start">
          <Select
            label="Applicability"
            options={APPLICABILITY_OPTIONS}
            value={value.applicability}
            onChange={(applicability) => onChange({ applicability, projectIds: [] })}
            isReadOnly={readOnly}
          />
          {value.applicability === PROMPT_APPLICABILITY.PROJECT_RESTRICTED && (
            <Select
              label="Project"
              isRequired
              placeholder="Select project"
              options={projects.map((p) => ({ value: String(p.id), label: p.name }))}
              value={value.projectIds.length ? String(value.projectIds[0]) : ""}
              onChange={(id) =>
                onChange({ projectIds: projects.filter((p) => String(p.id) === id).map((p) => p.id) })
              }
              error={errors.projectIds}
              isReadOnly={readOnly}
            />
          )}
        </SimpleGrid>
      </SimpleGrid>

      <Text fontSize="sm" color="text.secondary" mt={4}>
        <Text as="span" fontWeight="bold" color="text.primary">
          Frozen for tests:
        </Text>{" "}
        {snapshot
          ? `${version.version} snapshot ${snapshot.id}, ${formatDateMedium(snapshot.frozenAt)}`
          : "No snapshot of this version has been frozen for tests."}
      </Text>
    </SectionCard>
  );
};

export default PromptVersionFields;
