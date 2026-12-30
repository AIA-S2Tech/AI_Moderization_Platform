// UI Kit demo – ScopeWorkspaceCard (S2-08).
// The 5 workspaces from config/methodology.js, starting with the v1.1 scope
// (concept 2): 3 workspaces in scope, Targeted Modernization and AI-Assisted out.

import React, { useState } from "react";
import { Text } from "@chakra-ui/react";
import ScopeWorkspaceCard, { ScopeWorkspaceGrid } from "../../../../components/scope/ScopeWorkspaceCard";
import { getDeliverablesByCapability } from "../../../../config/methodology";
import { DemoSection, DemoRow } from "../DemoSection";

const WORKSPACES = getDeliverablesByCapability();

const INITIAL = [
  "system-overview",
  "application-component-inventory",
  "evidence-gap-analysis",
  "business-rule-catalog",
  "rule-traceability-matrix",
  "sme-validation-package",
  "modernization-assessment",
  "modernization-alternatives-recommended-path",
];

const ScopeWorkspaceCardDemo = () => {
  const [selected, setSelected] = useState(INITIAL);

  return (
    <DemoSection
      id="scope-workspace-card"
      title="ScopeWorkspaceCard"
      description="components/scope/ScopeWorkspaceCard.jsx – one card per workspace. Out-of-scope workspaces stay visible but greyed, with an Out of Scope badge. Two columns on desktop, one on mobile."
    >
      <DemoRow label="Interactive – clear a workspace to see it greyed" direction="column" align="stretch">
        <ScopeWorkspaceGrid w="100%">
          {WORKSPACES.map((w) => (
            <ScopeWorkspaceCard key={w.capability} workspace={w} value={selected} onChange={setSelected} />
          ))}
        </ScopeWorkspaceGrid>
        <Text textStyle="caption">{selected.length} of 13 deliverables selected</Text>
      </DemoRow>

      <DemoRow label="Read-only" direction="column" align="stretch">
        <ScopeWorkspaceGrid w="100%">
          {WORKSPACES.slice(3, 5).map((w) => (
            <ScopeWorkspaceCard key={w.capability} workspace={w} value={selected} isReadOnly />
          ))}
        </ScopeWorkspaceGrid>
      </DemoRow>
    </DemoSection>
  );
};

export default ScopeWorkspaceCardDemo;
