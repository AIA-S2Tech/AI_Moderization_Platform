// Shared RepoStatusBadge (S3-02).
// StatusBadge for the three repositories (Evidence, Artifact, Certified Knowledge).
// Takes the status code the API stores and shows the label of that repository,
// e.g. evidence "VALIDATED" → "Approved for Use", artifacts "READY_FOR_CERTIFICATION" → "Reviewed".
// A label ("Approved for Use") works too. Codes, labels and colours: config/statusConfig.js.
//
// Props:
//   repository : "evidence" | "artifacts" | "certified"
//   status     : status code or label
//   size       : sm | md (default md)
//
// Examples:
//   <RepoStatusBadge repository="evidence" status="IN_REVIEW" />      → Pending Review
//   <RepoStatusBadge repository="artifacts" status="ESCALATED" size="sm" />
//   <RepoStatusBadge repository="certified" status="Withdrawn" />

import React from "react";
import StatusBadge from "./StatusBadge";
import { getRepositoryStatusLabel } from "../../config/statusConfig";

const RepoStatusBadge = ({ repository, status, ...rest }) => (
  <StatusBadge status={getRepositoryStatusLabel(repository, status)} {...rest} />
);

export default RepoStatusBadge;
