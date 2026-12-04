// PromptMappingsPanel (S2-62) – deliverable → approved action → prompt family →
// compatible templates. A deliverable can have several prompts and a prompt can serve
// several deliverables, so every prompt of this family's deliverables is listed.
//
// Props:
//   mappings : from prompt.service getPromptMappings()
//   familyId : the open prompt family (shown in bold)

import React from "react";
import { Text } from "@chakra-ui/react";
import DataTable from "../common/DataTable";
import SectionCard from "../common/SectionCard";

const PromptMappingsPanel = ({ mappings = [], familyId }) => {
  const deliverableIds = mappings.filter((m) => m.familyId === familyId).map((m) => m.deliverableId);
  const rows = mappings
    .filter((m) => deliverableIds.includes(m.deliverableId))
    .map((m) => ({ ...m, key: `${m.deliverableId}:${m.actionId}:${m.familyId}` }));

  const columns = [
    { key: "deliverableName", header: "Deliverable" },
    { key: "actionLabel", header: "Approved action" },
    {
      key: "familyId",
      header: "Prompt family",
      render: (m) => (
        <Text as="span" fontWeight={m.familyId === familyId ? "bold" : "normal"}>
          {m.familyId} {m.familyName}
        </Text>
      ),
    },
    {
      key: "templates",
      header: "Compatible templates",
      render: (m) => m.templates.map((t) => `${t.name} ${t.version}`).join(", ") || "None",
    },
  ];

  return (
    <SectionCard title="Action mappings" mt={6} bodyPadding={0}>
      <DataTable
        columns={columns}
        data={rows}
        rowKey="key"
        size="sm"
        ariaLabel="Action mappings"
        emptyState={
          <Text p={4} fontSize="sm" color="text.muted">
            This prompt is not mapped to an approved action yet.
          </Text>
        }
      />
    </SectionCard>
  );
};

export default PromptMappingsPanel;
