// Shared RecommendationSelect (S3-30, Artifact p4).
// The reviewer's recommendation: Revision required / Accept / Escalate. Returns the code the
// API stores (CHANGES_REQUESTED / APPROVED / ESCALATE), see config/artifacts.js.
//
// Props:
//   value    : recommendation code ("" = nothing selected)
//   onChange : (code) => void
//   ...rest  : any prop of Select – error, helpText, isRequired, isDisabled, isReadOnly
//
// Example:
//   <RecommendationSelect isRequired value={recommendation} onChange={setRecommendation} />

import React from "react";
import Select from "./Select";
import { RECOMMENDATION_LABELS } from "../../config/artifacts";

const OPTIONS = Object.entries(RECOMMENDATION_LABELS).map(([value, label]) => ({ value, label }));

const RecommendationSelect = ({ label = "Recommendation", placeholder = "Select a recommendation", ...rest }) => (
  <Select label={label} placeholder={placeholder} options={OPTIONS} {...rest} />
);

export default RecommendationSelect;
