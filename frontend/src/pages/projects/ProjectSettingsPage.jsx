// Project Settings (S2-34) – /admin/settings. Hub for the project's settings pages
// (Project Scope concept 6, "Quick Access › Project Settings"):
//   Scope         → Screen 2 in change mode (Project Scope & Configuration)
//   Scope History → Screen 5 (Project Scope Change & History)
//   Prompt Assignments → Prompt Management Screen C (S2-63)
// Users, permissions and integrations get their cards when those pages exist.

import React from "react";
import { useNavigate } from "react-router-dom";
import { Box, Flex, SimpleGrid, Text } from "@chakra-ui/react";
import { FiChevronRight, FiClock, FiFileText, FiSliders } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import { ROUTES } from "../../config/routes";

const SETTINGS = [
  {
    id: "scope",
    icon: FiSliders,
    title: "Scope",
    description: "Select the workspaces and deliverables in scope and save a draft scope.",
    path: ROUTES.PROJECT_SCOPE,
  },
  {
    id: "scopeHistory",
    icon: FiClock,
    title: "Scope History",
    description: "Review proposed changes, authorize them, and see prior scope baselines.",
    path: ROUTES.PROJECT_SCOPE_HISTORY,
  },
  {
    id: "promptAssignments",
    icon: FiFileText,
    title: "Prompt Assignments",
    description: "Pin authorized prompt versions to the in-scope approved actions.",
    path: ROUTES.PROJECT_PROMPT_ASSIGNMENTS,
  },
];

const ProjectSettingsPage = () => {
  const navigate = useNavigate();

  return (
    <Box>
      <PageHeader title="Project Settings" subtitle="Manage the project's scope and its change history." mb={6} />

      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
        {SETTINGS.map(({ id, icon: Icon, title, description, path }) => (
          <Card key={id} as="button" type="button" textAlign="left" isHoverable onClick={() => navigate(path)}>
            <Flex align="center" gap={4}>
              <Flex
                align="center"
                justify="center"
                boxSize="40px"
                borderRadius="lg"
                bg="navy.50"
                color="navy.800"
                flexShrink={0}
                aria-hidden="true"
              >
                <Icon />
              </Flex>
              <Box flex="1" minW={0}>
                <Text fontWeight="semibold" color="text.primary">
                  {title}
                </Text>
                <Text fontSize="sm" color="text.muted">
                  {description}
                </Text>
              </Box>
              <Box as={FiChevronRight} color="text.muted" aria-hidden="true" />
            </Flex>
          </Card>
        ))}
      </SimpleGrid>
    </Box>
  );
};

export default ProjectSettingsPage;
