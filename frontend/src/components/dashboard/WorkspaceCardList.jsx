// WorkspaceCardList (T-26, scope S2-11).
// Centre section of the dashboard: "METHODOLOGY WORKSPACES" with the 5 WorkspaceCards.
// Cards (number, title, description, tone, route) come from config/workspaces.js;
// status and % from workspace.service getWorkspaces().
// With the project scope (S2-11, concept 3 – utils/scopeProgress.js):
//   subtitle "Active scope v1.1 | 3 workspaces | 8 deliverables"
//   in scope     : "x of y deliverables complete", status and % from in-scope deliverables only
//   out of scope : greyed, "Out of Scope" + "Disabled", not clickable
//
// Props:
//   workspaces : workspace.service getWorkspaces() result [{ id, status, percentComplete }]
//   progress   : scope.service getProjectProgress() result – without it the cards show
//                the workspace.service % as before
//   isLoading  : skeletons instead of the status & percentage
//   ...rest    : props for the SectionCard
//
// Example:
//   <WorkspaceCardList workspaces={workspaces} progress={progress} isLoading={!workspaces} />

import React from "react";
import { Stack } from "@chakra-ui/react";
import SectionCard from "../common/SectionCard";
import WorkspaceCard from "./WorkspaceCard";
import { WORKSPACE_LIST } from "../../config/workspaces";
import { applyScope, scopeByCapability } from "../../utils/scopeProgress";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// "Active scope v1.1 | 3 workspaces | 8 deliverables"
export const formatActiveScope = (progress) => {
  if (!progress?.scopeVersion) return "No active scope";
  const inScope = progress.workspaces.filter((w) => w.inScope).length;
  return `Active scope ${progress.scopeVersion} | ${plural(inScope, "workspace")} | ${plural(progress.total, "deliverable")}`;
};

const WorkspaceCardList = ({ workspaces = [], progress, isLoading = false, ...rest }) => {
  const byId = Object.fromEntries(workspaces.map((ws) => [ws.id, ws]));
  const scopeById = scopeByCapability(progress);

  return (
    <SectionCard
      title="Methodology Workspaces"
      subtitle={progress ? formatActiveScope(progress) : undefined}
      showDivider={false}
      bodyProps={{ pt: 0 }}
      {...rest}
    >
      <Stack as="nav" aria-label="Methodology workspaces" spacing={3}>
        {WORKSPACE_LIST.map((config) => {
          const row = applyScope(byId[config.id], scopeById[config.id]);
          return (
            <WorkspaceCard
              key={config.id}
              number={config.number}
              title={config.title}
              description={config.subtitle}
              tone={config.theme}
              status={row.status}
              percentComplete={row.percentComplete}
              detail={row.detail}
              isOutOfScope={row.isOutOfScope}
              to={config.path}
              isLoading={isLoading}
            />
          );
        })}
      </Stack>
    </SectionCard>
  );
};

export default WorkspaceCardList;
