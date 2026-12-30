// Shared ReasonDialog (S3-13).
// A pop-up that asks for a required reason before a decision is saved – used for Hold,
// Reject, Revision required, Escalate, Withdraw and Revoke. Confirm stays disabled while
// the reason is empty; the reason is passed to onConfirm.
//
// Props:
//   isOpen, onClose
//   onConfirm    : (reason) => void | Promise – the page saves the decision
//   title        : e.g. "Place EV-004 on hold"
//   message      : optional text above the reason box
//   label        : field label (default "Reason")
//   placeholder  : optional hint inside the box
//   confirmLabel : button text (default "Confirm")
//   isDanger     : red confirm button (e.g. Reject, Withdraw)
//   isSaving     : spinner on the confirm button while the page saves
//
// e.g. <ReasonDialog isOpen={isOpen} onClose={onClose} title="Reject evidence"
//        confirmLabel="Reject" isDanger onConfirm={(reason) => save("REJECTED", reason)} />

import React, { useEffect, useState } from "react";
import { Stack, Text, Textarea } from "@chakra-ui/react";
import Button from "./Button";
import FormField, { FIELD_STYLES } from "./FormField";
import Modal from "./Modal";

const ReasonDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  label = "Reason",
  placeholder,
  confirmLabel = "Confirm",
  isDanger = false,
  isSaving = false,
}) => {
  const [reason, setReason] = useState("");

  // Start empty every time it opens.
  useEffect(() => {
    if (isOpen) setReason("");
  }, [isOpen]);

  const isEmpty = !reason.trim();

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? () => {} : onClose}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
            Cancel
          </Button>
          <Button
            variant={isDanger ? "danger" : "primary"}
            onClick={() => onConfirm && onConfirm(reason.trim())}
            isDisabled={isEmpty}
            isLoading={isSaving}
            loadingText={confirmLabel}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Stack spacing={3}>
        {message && (
          <Text fontSize="sm" color="text.secondary">
            {message}
          </Text>
        )}
        <FormField label={label} isRequired>
          <Textarea
            {...FIELD_STYLES}
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={placeholder}
          />
        </FormField>
      </Stack>
    </Modal>
  );
};

export default ReasonDialog;
