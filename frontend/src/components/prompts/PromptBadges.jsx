import React from "react";
import { HStack } from "@chakra-ui/react";
import StatusBadge from "../common/StatusBadge";

// Prompt Management badges (S2-57) – built on StatusBadge; colours from config/statusConfig.js.

// Examples:
//   <LifecycleStatus status="Published" />               Draft | Published | Retired
//   <ApplicabilityTag applicability="Project-restricted" />   Standard | Project-restricted
//   <VersionChip version="v0.2" isDefault />              "v0.2" + "Default" marker
//   <AssignmentStatus status="Missing eligible prompt" /> Pinned | Missing eligible prompt
//                                                          | Retired – action needed

// Prompt version lifecycle.
export const LifecycleStatus = ({ status, ...rest }) => <StatusBadge status={status} {...rest} />;

// Who may use a prompt version.
export const ApplicabilityTag = ({ applicability, ...rest }) => <StatusBadge status={applicability} {...rest} />;

// Version number, with a "Default" marker for the compatible default version.
export const VersionChip = ({ version, isDefault = false, size = "md", ...rest }) => (
  <HStack as="span" spacing={1} display="inline-flex" {...rest}>
    <StatusBadge status={version} size={size} />
    {isDefault && <StatusBadge status="Default" size={size} />}
  </HStack>
);

// Status of a project prompt assignment.
export const AssignmentStatus = ({ status, ...rest }) => <StatusBadge status={status} {...rest} />;
