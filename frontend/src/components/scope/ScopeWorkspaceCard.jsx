// ScopeWorkspaceCard (S2-08).
// One card per methodology workspace on the Project Scope & Configuration screen
// (concept 2): the workspace checkbox with its deliverables, built on ScopeCheckboxTree.
// A workspace with no deliverables selected is out of scope: it stays visible but
// greyed (light grey background, muted text) and shows an "Out of Scope" badge, so the
// state is not shown by colour alone.
//
// Props:
//   workspace  : { capability, step, label, deliverables: [{ id, name }] } – one entry of
//                config/methodology.js getDeliverablesByCapability()
//   value      : selected deliverable ids (all workspaces – other ids are kept as they are)
//   onChange   : (ids) => void
//   isReadOnly : show only (scope history)
//   ...rest    : props for the Card
//
// ScopeWorkspaceGrid lays the cards out: two columns on desktop, one on mobile.
//
// Example:
//   <ScopeWorkspaceGrid>
//     {getDeliverablesByCapability().map((w) => (
//       <ScopeWorkspaceCard key={w.capability} workspace={w} value={ids} onChange={setIds} />
//     ))}
//   </ScopeWorkspaceGrid>

import React from "react";
import { Box, SimpleGrid } from "@chakra-ui/react";
import Card from "../common/Card";
import StatusBadge from "../common/StatusBadge";
import ScopeCheckboxTree from "./ScopeCheckboxTree";

export const ScopeWorkspaceGrid = ({ children, ...rest }) => (
  <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={4} {...rest}>
    {children}
  </SimpleGrid>
);

const ScopeWorkspaceCard = ({ workspace, value = [], onChange, isReadOnly = false, ...rest }) => {
  const { capability, step, label, deliverables = [] } = workspace;
  const isInScope = deliverables.some((d) => value.includes(d.id));

  const groups = [
    {
      id: capability,
      label: `${step}. ${label}`,
      items: deliverables.map((d) => ({ id: d.id, label: d.name })),
    },
  ];

  return (
    <Card
      position="relative"
      bg={isInScope ? "bg.surface" : "bg.subtle"}
      boxShadow={isInScope ? "card" : "none"}
      transition="background-color 0.15s ease"
      {...rest}
    >
      {!isInScope && (
        <Box position="absolute" top={4} right={4}>
          <StatusBadge status="Out of Scope" size="sm" />
        </Box>
      )}
      <ScopeCheckboxTree
        groups={groups}
        value={value}
        onChange={onChange}
        isReadOnly={isReadOnly}
        color={isInScope ? "text.primary" : "text.muted"}
        pr={isInScope ? 0 : 24} // room for the badge
      />
    </Card>
  );
};

export default ScopeWorkspaceCard;
