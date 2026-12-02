// Screen B: Prompt Management & Editor (S2-61).
// Part 1: layout, version history and read-only mode. Part 2 adds the route
// (/methodology/prompts/:familyId, opened from the Prompt Library), Save draft,
// Record review and Create new version.
// Prompt Management Conceptual Screens, screen 2: family header, the full prompt
// text in the PromptEditor and the VersionHistoryList beside it.
// A Draft is editable; Published and Retired versions open read-only.
// Data comes from services/prompt.service.js (mock now, APIs next sprint).

import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Box, Flex, Grid, Skeleton, Text } from "@chakra-ui/react";
import PageHeader from "../../components/common/PageHeader";
import PromptEditor from "../../components/prompts/PromptEditor";
import VersionHistoryList from "../../components/prompts/VersionHistoryList";
import { APPLICABILITY_LABELS, isEditableVersion } from "../../config/prompts";
import { getPromptFamily } from "../../services/prompt.service";

const PromptManagementPage = () => {
  const { familyId } = useParams();
  const [family, setFamily] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [text, setText] = useState("");

  useEffect(() => {
    let active = true;
    getPromptFamily(familyId).then((data) => {
      if (!active) return;
      setFamily(data);
      // Open the newest version (the draft when there is one).
      setSelectedId(data.versions[0]?.id || null);
      setText(data.versions[0]?.text || "");
    });
    return () => {
      active = false;
    };
  }, [familyId]);

  if (!family) return <Skeleton h="480px" borderRadius="xl" />;

  const version = family.versions.find((v) => v.id === selectedId) || family.versions[0];
  const parent = family.versions.find((v) => v.id === version?.parentVersionId);
  const readOnly = !isEditableVersion(version);

  const openVersion = (v) => {
    setSelectedId(v.id);
    setText(v.text || "");
  };

  return (
    <Box>
      <PageHeader title={family.title} mb={3} />

      {version && (
        <Box mb={6}>
          <Flex gap={6} wrap="wrap" fontSize="sm" fontWeight="bold" color="text.primary">
            <Text>
              Version: {version.version} ({version.status})
            </Text>
            <Text>Parent: {parent?.version || "None"}</Text>
            <Text>Applicability: {APPLICABILITY_LABELS[version.applicability] || version.applicability}</Text>
          </Flex>
          <Text fontSize="sm" color="text.secondary" mt={1}>
            {family.id} · Mapped action: {family.mappedActions.map((a) => a.label).join(", ") || "None"} |{" "}
            {family.workspace || "All workspaces"} / {family.tierLabel}
          </Text>
        </Box>
      )}

      <Grid templateColumns={{ base: "minmax(0, 1fr)", lg: "minmax(0, 2.5fr) minmax(0, 1fr)" }} gap={6} alignItems="stretch">
        <PromptEditor
          value={text}
          savedValue={version?.text || ""}
          onChange={setText}
          readOnly={readOnly}
          canCopy
          exportName={`${family.id}-${version?.version || "draft"}.txt`}
        />
        <VersionHistoryList
          versions={family.versions}
          selectedId={version?.id}
          defaultVersionId={family.defaultVersionId}
          onSelect={openVersion}
        />
      </Grid>
    </Box>
  );
};

export default PromptManagementPage;
