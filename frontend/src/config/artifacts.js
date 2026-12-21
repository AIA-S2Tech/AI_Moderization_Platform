// Artifact Repository config (S3-29) – status codes and reviewer recommendations.
// Codes are what the API stores, labels are shown. The status labels and colours live in
// config/statusConfig.js (S3-02); the AR-001 display ID format in config/repositories.js.

import { REPOSITORY_KEYS } from "./repositories";
import { REPOSITORY_STATUSES } from "./statusConfig";

// Artifact status codes (artifacts.status).
export const ARTIFACT_STATUS = {
  GENERATED: "GENERATED",
  AVAILABLE: "AVAILABLE", // supporting files
  IN_REVIEW: "IN_REVIEW",
  REVISION_REQUIRED: "REVISION_REQUIRED",
  ESCALATED: "ESCALATED", // blocks acceptance and certification
  REVIEWED: "READY_FOR_CERTIFICATION", // shown as "Reviewed"
  CERTIFIED: "CERTIFIED",
};

// { GENERATED: "Generated", …, READY_FOR_CERTIFICATION: "Reviewed", … }
export const ARTIFACT_STATUS_LABELS = REPOSITORY_STATUSES[REPOSITORY_KEYS.ARTIFACTS];

// What a reviewer recommends (artifact_reviews.decision). The project lead records the
// overall outcome separately; a recommendation never accepts the artifact by itself.
export const RECOMMENDATION = {
  REVISION_REQUIRED: "CHANGES_REQUESTED",
  ACCEPT: "APPROVED",
  ESCALATE: "ESCALATE",
};

// In the order of the design (Artifact p4): Revision required / Accept / Escalate.
export const RECOMMENDATION_LABELS = {
  [RECOMMENDATION.REVISION_REQUIRED]: "Revision required",
  [RECOMMENDATION.ACCEPT]: "Accept",
  [RECOMMENDATION.ESCALATE]: "Escalate",
};
