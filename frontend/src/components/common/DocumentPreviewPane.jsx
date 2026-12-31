// DocumentPreviewPane (S3-66, Certified p2).
// Read-only preview of one stored document, labelled "Preview".
//   PDF with a file address (src) : shown inline in the pane.
//   Word and other types, or a PDF that cannot be shown : a download card with the file
//   name and size, and a Download button when onDownload is given.
// Nothing in the pane can change the document.
//
// Props:
//   fileName   : stored file name, e.g. "System Overview v1.0.pdf"
//   fileType   : optional extension when the name has none, e.g. "pdf"
//   sizeBytes  : optional file size in bytes
//   src        : optional address of the file to show inline (PDFs only), e.g. an object URL
//   isLoading  : show "Loading preview…" while the file is fetched
//   onDownload : optional () => void – the card's Download button
//   ...rest    : props for the outer box (h, minH, etc.)
//
// Examples:
//   <DocumentPreviewPane fileName="System Overview.pdf" src={pdfUrl} />
//   <DocumentPreviewPane fileName="Inventory.xlsx" sizeBytes={48213} onDownload={download} />

import React from "react";
import { Box, Flex, Spinner, Text } from "@chakra-ui/react";
import { FiDownload } from "react-icons/fi";
import Button from "./Button";
import FileTypeIcon, { getFileType } from "./FileTypeIcon";
import { formatFileSize } from "./FileManifestTree";

const DocumentPreviewPane = ({ fileName, fileType, sizeBytes, src, isLoading = false, onDownload, ...rest }) => {
  // From the name ("….pdf"); when the name has no known extension, from fileType.
  const fromName = getFileType(fileName || "");
  const type = fromName !== "generic" ? fromName : getFileType(fileType || "");
  const showInline = type === "pdf" && Boolean(src);
  const size = formatFileSize(sizeBytes);

  let body;
  if (isLoading) {
    body = (
      <Flex direction="column" align="center" gap={3} color="text.secondary">
        <Spinner size="md" />
        <Text>Loading preview…</Text>
      </Flex>
    );
  } else if (showInline) {
    body = (
      <Box
        as="iframe"
        src={src}
        title={`Preview of ${fileName || "document"}`}
        w="100%"
        h="100%"
        minH="520px"
        border="1px solid"
        borderColor="border.default"
        borderRadius="md"
        bg="white"
      />
    );
  } else {
    // Download card: Word, Excel, Visio, zip … (and a PDF without a file address).
    body = (
      <Flex
        direction="column"
        align="center"
        textAlign="center"
        gap={3}
        p={6}
        bg="white"
        border="1px solid"
        borderColor="border.default"
        borderRadius="md"
        maxW="360px"
        w="100%"
      >
        <FileTypeIcon fileName={fileName} type={type} boxSize="40px" />
        <Box minW={0} maxW="100%">
          <Text fontWeight="semibold" color="text.primary" wordBreak="break-word">
            {fileName || "Document"}
          </Text>
          {size && (
            <Text textStyle="caption" mt={1}>
              {size}
            </Text>
          )}
        </Box>
        <Text textStyle="caption">Download the file to open it.</Text>
        {onDownload && (
          <Button variant="outline" size="sm" leftIcon={<FiDownload />} onClick={onDownload}>
            Download
          </Button>
        )}
      </Flex>
    );
  }

  return (
    <Flex
      as="section"
      aria-label="Preview"
      direction="column"
      bg="bg.subtle"
      border="1px solid"
      borderColor="border.default"
      borderRadius="xl"
      p={4}
      gap={3}
      minH="320px"
      {...rest}
    >
      <Text fontWeight="bold" color="text.primary">
        Preview
      </Text>
      <Flex flex="1" align="center" justify="center" minH={0}>
        {body}
      </Flex>
    </Flex>
  );
};

export default DocumentPreviewPane;
