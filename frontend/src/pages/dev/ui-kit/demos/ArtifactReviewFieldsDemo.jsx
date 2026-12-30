// UI Kit demo – ReviewerMultiSelect, RecommendationSelect (S3-30).

import React, { useState } from "react";
import { SimpleGrid } from "@chakra-ui/react";
import RecommendationSelect from "../../../../components/common/RecommendationSelect";
import ReviewerMultiSelect from "../../../../components/common/ReviewerMultiSelect";
import { RECOMMENDATION } from "../../../../config/artifacts";
import { DemoSection, DemoRow } from "../DemoSection";

const REVIEWERS = [
  { value: 1, label: "Linda Park" },
  { value: 2, label: "Ravi Menon" },
  { value: 3, label: "Alexandria Montgomery-Fitzgerald, Senior Eligibility Policy Reviewer" },
];

const ArtifactReviewFieldsDemo = () => {
  const [reviewers, setReviewers] = useState([]);
  const [recommendation, setRecommendation] = useState("");

  return (
    <DemoSection
      id="artifact-review-fields"
      title="ReviewerMultiSelect / RecommendationSelect"
      description="components/common – used when assigning and recording an artifact review. ReviewerMultiSelect returns an array of user ids; RecommendationSelect returns the recommendation code."
    >
      <DemoRow
        label={`Default – selected ids: ${reviewers.join(", ") || "none"}; code: ${recommendation || "none"}`}
        display="block"
      >
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <ReviewerMultiSelect isRequired options={REVIEWERS} value={reviewers} onChange={setReviewers} />
          <RecommendationSelect isRequired value={recommendation} onChange={setRecommendation} />
        </SimpleGrid>
      </DemoRow>

      <DemoRow label="Error – goes away once something is selected" display="block">
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <ReviewerMultiSelect
            options={REVIEWERS}
            value={reviewers}
            onChange={setReviewers}
            error={reviewers.length ? "" : "Select at least one reviewer."}
          />
          <RecommendationSelect
            value={recommendation}
            onChange={setRecommendation}
            error={recommendation ? "" : "Select a recommendation."}
          />
        </SimpleGrid>
      </DemoRow>

      <DemoRow label="Disabled" display="block">
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <ReviewerMultiSelect isDisabled options={REVIEWERS} />
          <RecommendationSelect isDisabled />
        </SimpleGrid>
      </DemoRow>

      <DemoRow label="Read-only – e.g. a submitted review" display="block">
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <ReviewerMultiSelect isReadOnly options={REVIEWERS} value={[1, 3]} />
          <RecommendationSelect isReadOnly value={RECOMMENDATION.ACCEPT} />
        </SimpleGrid>
      </DemoRow>

      <DemoRow label="No authorized reviewers" display="block">
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <ReviewerMultiSelect options={[]} />
        </SimpleGrid>
      </DemoRow>
    </DemoSection>
  );
};

export default ArtifactReviewFieldsDemo;
