// Projects (S2-34). Start of the scope navigation flow (Project Scope concept 6):
//   NEW PROJECT      : Create project → Screen 1 (Create project, S2-07) → Configure scope
//                      → Screen 2 → Review & activate → Screen 3 (Home).
//   EXISTING PROJECT : Open → Screen 3 (Home); Scope → Project Settings › Scope (Screen 2).
// A project still being created (setup draft) shows with "Continue setup".
// Data comes from services/scope.service.js: the current project and the project being
// set up (projects API, S2-20).

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { FiArrowRight, FiPlus, FiSliders } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import SectionCard from "../../components/common/SectionCard";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import StatusBadge from "../../components/common/StatusBadge";
import { useAppToast } from "../../components/common/Toast";
import { ROUTES } from "../../config/routes";
import { getProject, getProjectSetupDraft } from "../../services/scope.service";

// "State of Example | Eligibility Mainframe (ELIG) | Methodology v1.0"
const projectDetails = (project) =>
  [project.client, project.system, project.methodologyVersion && `Methodology ${project.methodologyVersion}`]
    .filter(Boolean)
    .join("  |  ");

const ProjectRow = ({ project, actions }) => (
  <Card as="li" listStyleType="none">
    <Flex justify="space-between" align="center" gap={4} wrap="wrap">
      <Stack spacing={1} minW={0}>
        <Flex align="center" gap={3} wrap="wrap">
          <Text fontWeight="semibold" color="text.primary">
            {project.name || "Untitled project"}
          </Text>
          <StatusBadge status={project.status} size="sm" />
        </Flex>
        <Text fontSize="sm" color="text.muted">
          {projectDetails(project) || "No details yet"}
        </Text>
      </Stack>
      <Flex gap={3} wrap="wrap">
        {actions}
      </Flex>
    </Flex>
  </Card>
);

const ProjectsPage = () => {
  const navigate = useNavigate();
  const toast = useAppToast();
  const [projects, setProjects] = useState(null); // { active, draft }

  useEffect(() => {
    let isMounted = true;
    Promise.all([getProject(), getProjectSetupDraft()])
      .then(([active, draft]) => isMounted && setProjects({ active, draft }))
      .catch(() => {
        if (!isMounted) return;
        setProjects({ active: null, draft: null });
        toast.error("Could not load the projects. Please try again.");
      });
    return () => {
      isMounted = false;
    };
  }, [toast]);

  const createButton = (
    <Button leftIcon={<FiPlus />} onClick={() => navigate(ROUTES.PROJECT_NEW)}>
      Create project
    </Button>
  );

  return (
    <Stack spacing={6}>
      <PageHeader title="Projects" subtitle="Open a project or set up a new one." actions={createButton} />

      <SectionCard title="Projects">
        {!projects ? (
          <Stack spacing={3}>
            {[1, 2].map((n) => (
              <Skeleton key={n} h="72px" borderRadius="xl" />
            ))}
          </Stack>
        ) : !projects.active && !projects.draft ? (
          <Text color="text.muted">No projects yet. Use Create project to set one up.</Text>
        ) : (
          <Stack as="ul" spacing={3} m={0} aria-label="Projects">
            {projects.draft && (
              <ProjectRow
                project={projects.draft}
                actions={
                  <Button variant="outline" rightIcon={<FiArrowRight />} onClick={() => navigate(ROUTES.PROJECT_NEW)}>
                    Continue setup
                  </Button>
                }
              />
            )}
            {projects.active && (
              <ProjectRow
                project={projects.active}
                actions={
                  <>
                    <Button variant="outline" leftIcon={<FiSliders />} onClick={() => navigate(ROUTES.PROJECT_SCOPE)}>
                      Scope
                    </Button>
                    <Button rightIcon={<FiArrowRight />} onClick={() => navigate(ROUTES.DASHBOARD)}>
                      Open
                    </Button>
                  </>
                }
              />
            )}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
};

export default ProjectsPage;
