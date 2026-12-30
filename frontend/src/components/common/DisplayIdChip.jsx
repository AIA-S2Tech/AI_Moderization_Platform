// Shared DisplayIdChip (S3-02).
// The short ID people quote for a repository record: EV-001 (evidence), AR-001 (artifact).
// The backend sets it (display_id column); format helper: formatDisplayId in config/repositories.js.
//
// Props:
//   id   : display ID, e.g. "EV-001"
//   size : sm | md (default md)
//
// Examples:
//   <DisplayIdChip id="EV-001" />
//   <DisplayIdChip id="AR-002" size="sm" />

import React from "react";
import { Box } from "@chakra-ui/react";

const sizeStyles = {
  sm: { fontSize: "2xs", px: 1.5, py: "1px" },
  md: { fontSize: "xs", px: 2, py: "2px" },
};

const DisplayIdChip = ({ id, size = "md", ...rest }) => {
  if (!id) return null;
  const s = sizeStyles[size] || sizeStyles.md;
  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      whiteSpace="nowrap"
      fontFamily="mono"
      fontWeight="semibold"
      lineHeight="normal"
      color="text.primary"
      bg="bg.subtle"
      border="1px solid"
      borderColor="border.default"
      borderRadius="md"
      {...s}
      {...rest}
    >
      {id}
    </Box>
  );
};

export default DisplayIdChip;
