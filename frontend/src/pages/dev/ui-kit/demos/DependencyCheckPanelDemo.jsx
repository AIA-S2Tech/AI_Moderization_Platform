// UI Kit demo – DependencyCheckPanel (S2-10).
// Prerequisites come from config/methodology.js, as on the scope screen.

import React, { useState } from "react";
import { findMissingPrerequisites } from "../../../../config/methodology";
import DependencyCheckPanel from "../../../../components/scope/DependencyCheckPanel";
import { DemoSection, DemoRow } from "../DemoSection";

// Rule Traceability Matrix + Modernization Assessment without their inputs:
// Business Rule Catalog and System Overview are required, so activation is blocked.
const BLOCKED_SELECTION = ["rule-traceability-matrix", "modernization-assessment"];

// Existing project: Business Rule Catalog is not selected but already has a validated artifact.
const COVERED = [{ deliverableId: "targeted-transformation-package", prerequisiteId: "business-rule-catalog", required: true }];

const DependencyCheckPanelDemo = () => {
  const [selected, setSelected] = useState(BLOCKED_SELECTION);
  const missing = findMissingPrerequisites(selected);

  return (
    <DemoSection
      id="dependency-check-panel"
      title="DependencyCheckPanel"
      description="components/scope/DependencyCheckPanel.jsx – prerequisites missing for the selected deliverables. Required (red) blocks activation, Recommended (amber) only warns, and prerequisites covered by an existing validated artifact are listed too."
    >
      <DemoRow label="Interactive – Add to scope clears the warning" direction="column" align="stretch">
        <DependencyCheckPanel
          w="100%"
          missing={missing}
          onAddPrerequisite={(id) => setSelected((prev) => [...prev, id])}
        />
      </DemoRow>

      <DemoRow label="Recommended only + covered by an existing artifact" direction="column" align="stretch">
        <DependencyCheckPanel
          w="100%"
          missing={findMissingPrerequisites(["evidence-gap-analysis"])}
          satisfied={COVERED}
        />
      </DemoRow>

      <DemoRow label="All covered / nothing selected / loading" direction="column" align="stretch">
        <DependencyCheckPanel w="100%" missing={[]} />
        <DependencyCheckPanel w="100%" hasSelection={false} />
        <DependencyCheckPanel w="100%" isLoading />
      </DemoRow>
    </DemoSection>
  );
};

export default DependencyCheckPanelDemo;
