// PromptEditor (S2-59) – large editor for the full executable prompt text.
// Plain text, so pasted text keeps its line breaks, indentation and structure
// (no Word attachment). Shows character / line count and unsaved changes, opens
// full screen, and becomes read-only for Published and Retired versions.
// Copy / export only when canCopy (authorized users).
//
// Props:
//   value      : current text
//   savedValue : text as last saved – used for the "Unsaved changes" state
//   onChange   : (text) => void
//   readOnly   : true for Published / Retired versions
//   onSave     : () => void – shows "Save draft" (omit to hide)
//   isSaving   : loading state of Save draft
//   canCopy    : authorized user – shows Copy and Export
//   exportName : file name for Export (default "prompt.txt")
//   title      : card title (default "Prompt content")
//
// e.g. <PromptEditor value={text} savedValue={version.text} onChange={setText}
//        readOnly={!isEditableVersion(version)} onSave={save} canCopy />

import React, { useState } from "react";
import {
  Flex,
  Modal as ChakraModal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  Text,
  Textarea,
  useDisclosure,
} from "@chakra-ui/react";
import { FiCopy, FiDownload, FiMaximize2 } from "react-icons/fi";
import SectionCard from "../common/SectionCard";
import Button from "../common/Button";

const countLines = (text) => (text ? text.split("\n").length : 0);

const PromptEditor = ({
  value = "",
  savedValue = "",
  onChange,
  readOnly = false,
  onSave,
  isSaving = false,
  canCopy = false,
  exportName = "prompt.txt",
  title = "Prompt content",
  ...rest
}) => {
  const fullScreen = useDisclosure();
  const [copied, setCopied] = useState(false);
  const isDirty = !readOnly && value !== savedValue;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const exportText = () => {
    const url = URL.createObjectURL(new Blob([value], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportName;
    link.click();
    URL.revokeObjectURL(url);
  };

  // sizeProps: grows to fill the card (same height as the box beside it) or fixed in full screen.
  const editor = (sizeProps) => (
    <Textarea
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      isReadOnly={readOnly}
      aria-label={readOnly ? `${title} (read-only)` : title}
      placeholder={readOnly ? "" : "Enter or paste the complete prompt text…"}
      {...sizeProps}
      resize="vertical"
      fontFamily="mono"
      fontSize="sm"
      lineHeight="tall"
      whiteSpace="pre-wrap"
      spellCheck={false}
      bg={readOnly ? "bg.subtle" : "bg.surface"}
      color="text.primary"
      borderColor="border.default"
      focusBorderColor="navy.700"
    />
  );

  const status = (
    <Flex justify="space-between" align="center" wrap="wrap" gap={3} mt={3}>
      <Text fontSize="xs" color="text.muted">
        {value.length.toLocaleString()} characters · {countLines(value).toLocaleString()} lines
        {readOnly && " · Read-only – create a new version to edit"}
        {isDirty && (
          <Text as="span" color="text.alert" fontWeight="semibold">
            {" "}· Unsaved changes
          </Text>
        )}
      </Text>
      {onSave && !readOnly && (
        <Button size="sm" onClick={onSave} isLoading={isSaving} loadingText="Saving…" isDisabled={!isDirty}>
          Save draft
        </Button>
      )}
    </Flex>
  );

  const toolbar = (inFullScreen) => (
    <Flex gap={1}>
      {canCopy && (
        <>
          <Button size="sm" variant="ghost" leftIcon={<FiCopy />} onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button size="sm" variant="ghost" leftIcon={<FiDownload />} onClick={exportText}>
            Export
          </Button>
        </>
      )}
      {!inFullScreen && (
        <Button size="sm" variant="ghost" leftIcon={<FiMaximize2 />} onClick={fullScreen.onOpen}>
          Full screen
        </Button>
      )}
    </Flex>
  );

  return (
    <>
      <SectionCard
        // "Prompt content  |  Editable full-length text" as in the design (not uppercase).
        title={
          <Text as="span" fontSize="md" textTransform="none" letterSpacing="normal">
            {title}&nbsp;&nbsp;|&nbsp;&nbsp;{readOnly ? "Read-only version" : "Editable full-length text"}
          </Text>
        }
        actions={toolbar(false)}
        display="flex"
        flexDirection="column"
        bodyProps={{ flex: 1, display: "flex", flexDirection: "column" }}
        {...rest}
      >
        {editor({ flex: 1, minH: "360px" })}
        {status}
      </SectionCard>

      <ChakraModal isOpen={fullScreen.isOpen} onClose={fullScreen.onClose} size="full">
        <ModalContent bg="bg.page">
          <ModalHeader fontSize="lg" color="text.primary" pr={12}>
            <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
              {title}
              {toolbar(true)}
            </Flex>
          </ModalHeader>
          <ModalCloseButton color="text.muted" top={4} right={4} _focusVisible={{ boxShadow: "focus" }} />
          <ModalBody pb={6}>
            {editor({ h: "calc(100vh - 160px)" })}
            {status}
          </ModalBody>
        </ModalContent>
      </ChakraModal>
    </>
  );
};

export default PromptEditor;
