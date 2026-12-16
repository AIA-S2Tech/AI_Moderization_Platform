// UI Kit demo – RepoStatusBadge + DisplayIdChip (S3-02).
// Reads the status codes from config, so a new repository status appears here automatically.

import React from "react";
import RepoStatusBadge from "../../../../components/common/RepoStatusBadge";
import DisplayIdChip from "../../../../components/common/DisplayIdChip";
import { REPOSITORY_STATUSES } from "../../../../config/statusConfig";
import { DemoSection, DemoRow } from "../DemoSection";

const REPOSITORY_LABELS = {
  evidence: "Evidence intake status",
  artifacts: "Artifact status",
  certified: "Certified knowledge status",
};

const RepoBadgesDemo = () => (
  <DemoSection
    id="repo-badges"
    title="RepoStatusBadge / DisplayIdChip"
    description="components/common/RepoStatusBadge.jsx – takes the status code the API stores and shows the repository's label (codes and colours in config/statusConfig.js). components/common/DisplayIdChip.jsx – the record ID people quote."
  >
    {Object.entries(REPOSITORY_STATUSES).map(([repository, statuses]) => (
      <DemoRow key={repository} label={`${REPOSITORY_LABELS[repository]} (codes: ${Object.keys(statuses).join(", ")})`}>
        {Object.keys(statuses).map((code) => (
          <RepoStatusBadge key={code} repository={repository} status={code} />
        ))}
      </DemoRow>
    ))}

    <DemoRow label="Size sm / a label instead of a code">
      <RepoStatusBadge repository="evidence" status="IN_REVIEW" size="sm" />
      <RepoStatusBadge repository="evidence" status="Approved for Use" />
    </DemoRow>

    <DemoRow label="DisplayIdChip – md / sm">
      <DisplayIdChip id="EV-001" />
      <DisplayIdChip id="AR-001" />
      <DisplayIdChip id="EV-004" size="sm" />
      <DisplayIdChip id="AR-002" size="sm" />
    </DemoRow>
  </DemoSection>
);

export default RepoBadgesDemo;
