// Shared FileManifestTree (S3-07, Evidence p3).
// Read-only, expandable folder tree of a package's files, built from the manifest paths.
// Paths are shown exactly as uploaded (never renamed or re-cased). Per file: size,
// extraction status (Extracted / Failed / Skipped / Pending) and an "Excluded" tag with
// its reason. Folders start collapsed; click one to open it.
// Used on Evidence Details; reused later in Artifact traceability and the review packet.
//
// Props:
//   files      : [{ path, size, extractionStatus, isExcluded?, exclusionReason?, failureReason? }]
//                path uses "/" between folders, e.g. "COBOL/programs/PEN0100.cbl"
//   rootLabel  : optional top line, e.g. the package name "ProviderEnrollment.zip"
//   emptyText  : shown when there are no files (default "No files in this package.")
//
// e.g. <FileManifestTree rootLabel="ProviderEnrollment.zip" files={version.files} />

import React, { useMemo, useState } from "react";
import { Box, Flex, Icon, Text, chakra } from "@chakra-ui/react";
import { FiChevronDown, FiChevronRight, FiFile, FiFolder, FiPackage } from "react-icons/fi";
import StatusBadge from "./StatusBadge";

/** 2875 → "2.8 KB" */
export const formatFileSize = (bytes) => {
  if (bytes == null || Number.isNaN(Number(bytes))) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = Number(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
};

// "Pending" / "Extracted" … from the stored code (EXTRACTED).
const statusLabel = (code) => (code ? code.charAt(0) + code.slice(1).toLowerCase() : "");

// Flat paths → nested folders. Folders first, then files, each A–Z; names kept as given.
const buildTree = (files) => {
  const root = { folders: {}, files: [] };
  files.forEach((file) => {
    const parts = String(file.path).split("/").filter(Boolean);
    let node = root;
    parts.slice(0, -1).forEach((part, i) => {
      if (!node.folders[part]) {
        node.folders[part] = { name: part, path: parts.slice(0, i + 1).join("/"), folders: {}, files: [] };
      }
      node = node.folders[part];
    });
    node.files.push({ ...file, name: parts[parts.length - 1] || file.path });
  });
  return root;
};

const countFiles = (node) =>
  node.files.length + Object.values(node.folders).reduce((sum, f) => sum + countFiles(f), 0);

const byName = (a, b) => a.name.localeCompare(b.name);

const Row = ({ depth, children }) => (
  <Flex align="center" gap={2} pl={`${depth * 20 + 4}px`} pr={2} py={1.5} minH="34px" wrap="wrap">
    {children}
  </Flex>
);

const FileRow = ({ file, depth }) => (
  <Box as="li">
    <Row depth={depth}>
      <Icon as={FiFile} color="text.muted" aria-hidden="true" ml="18px" />
      <Text fontSize="sm" color="text.primary" title={file.path} wordBreak="break-all">
        {file.name}
      </Text>
      <Text fontSize="xs" color="text.muted">
        {formatFileSize(file.size)}
      </Text>
      {file.extractionStatus && <StatusBadge status={statusLabel(file.extractionStatus)} size="sm" />}
      {file.isExcluded && <StatusBadge status="Excluded" size="sm" />}
    </Row>
    {(file.isExcluded && file.exclusionReason) || file.failureReason ? (
      <Text fontSize="xs" color="text.secondary" pl={`${depth * 20 + 48}px`} pb={1}>
        {file.isExcluded && file.exclusionReason ? `Excluded: ${file.exclusionReason}` : file.failureReason}
      </Text>
    ) : null}
  </Box>
);

const FolderRow = ({ folder, depth }) => {
  const [isOpen, setIsOpen] = useState(false);
  const total = countFiles(folder);
  return (
    <Box as="li">
      <chakra.button
        type="button"
        w="100%"
        textAlign="left"
        borderRadius="md"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        _hover={{ bg: "bg.subtle" }}
        _focusVisible={{ boxShadow: "focus", outline: "none" }}
      >
        <Row depth={depth}>
          <Icon as={isOpen ? FiChevronDown : FiChevronRight} color="text.secondary" aria-hidden="true" />
          <Icon as={FiFolder} color="navy.700" aria-hidden="true" />
          <Text fontSize="sm" fontWeight="semibold" color="text.primary">
            {folder.name}
          </Text>
          <Text fontSize="xs" color="text.muted">
            {total === 1 ? "1 file" : `${total} files`}
          </Text>
        </Row>
      </chakra.button>
      {isOpen && <Level node={folder} depth={depth + 1} />}
    </Box>
  );
};

const Level = ({ node, depth }) => (
  <Box as="ul" listStyleType="none" m={0} p={0}>
    {Object.values(node.folders)
      .sort(byName)
      .map((folder) => (
        <FolderRow key={folder.path} folder={folder} depth={depth} />
      ))}
    {[...node.files].sort(byName).map((file) => (
      <FileRow key={file.path} file={file} depth={depth} />
    ))}
  </Box>
);

const FileManifestTree = ({ files = [], rootLabel, emptyText = "No files in this package.", ...rest }) => {
  const tree = useMemo(() => buildTree(files), [files]);

  return (
    <Box aria-label={rootLabel ? `Contents of ${rootLabel}` : "Package contents"} role="group" {...rest}>
      {rootLabel && (
        <Flex align="center" gap={2} px={1} py={1.5}>
          <Icon as={FiPackage} color="navy.700" aria-hidden="true" />
          <Text fontSize="sm" fontWeight="bold" color="text.primary" wordBreak="break-all">
            {rootLabel}
          </Text>
        </Flex>
      )}
      {files.length === 0 ? (
        <Text fontSize="sm" color="text.muted" px={1} py={2}>
          {emptyText}
        </Text>
      ) : (
        <Level node={tree} depth={rootLabel ? 1 : 0} />
      )}
    </Box>
  );
};

export default FileManifestTree;
