// UI Kit demo – TraceabilityPanel (S3-35).

import React, { useState } from "react";
import { Box, SimpleGrid, Text } from "@chakra-ui/react";
import TraceabilityPanel from "../../../../components/common/TraceabilityPanel";
import { DemoSection, DemoRow } from "../DemoSection";

const TraceabilityPanelDemo = () => {
  const [clicks, setClicks] = useState(0);

  return (
    <DemoSection
      id="traceability-panel"
      title="TraceabilityPanel"
      description="components/common – read-only: execution, prompt version, evidence and parent of one version. Used on Artifact details, the review materials and the Certified viewer."
    >
      <DemoRow label="As in the design (Artifact p2)" display="block">
        <Box maxW="420px">
          <TraceabilityPanel
            execution="RUN-014 (revision)"
            prompt="controlled revision v0.1"
            evidence="exact input manifest / baseline"
            parent="AR-002 v1.0"
            onViewRecords={() => setClicks((n) => n + 1)}
          />
          <Text textStyle="caption" mt={2}>
            Link clicked: {clicks}
          </Text>
        </Box>
      </DemoRow>

      <DemoRow label="Not recorded (e.g. a first manual upload: no run, prompt or parent) / long values, no link" display="block">
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <TraceabilityPanel evidence="Evidence baseline v1.2" />
          <TraceabilityPanel
            execution="RUN-2026-12-08-000145 (original generation)"
            prompt="Legacy Discovery – Application / Component Inventory generation v1.3"
            evidence="Evidence baseline v1.2 – EV-001 v1.1, EV-002 v1.0, EV-003 v2.0, EV-004 v1.0"
            parent="AR-002 v1.0"
          />
        </SimpleGrid>
      </DemoRow>
    </DemoSection>
  );
};

export default TraceabilityPanelDemo;
