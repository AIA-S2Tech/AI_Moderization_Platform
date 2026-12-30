import React from "react";
import Button from "./Button";
import Modal from "./Modal";

// Yes/No confirmation built on Modal. e.g.
// <ConfirmDialog isOpen={isOpen} onClose={onClose} onConfirm={runAction}
//   title="Run 'Generate System Overview'?"
//   message="The AI workflow will create a new artifact with status 'Generated' in this workspace."
//   confirmLabel="Run" />
// isConfirmLoading: optional – spinner on the confirm button and Cancel disabled
// while an async confirm is running (e.g. Activate project, S2-12).
const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  isConfirmLoading = false,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={isConfirmLoading ? () => {} : onClose}
    title={title}
    size="md"
    footer={
      <>
        <Button variant="outline" onClick={onClose} isDisabled={isConfirmLoading}>
          {cancelLabel}
        </Button>
        <Button onClick={onConfirm} isLoading={isConfirmLoading} loadingText={confirmLabel}>
          {confirmLabel}
        </Button>
      </>
    }
  >
    {message}
  </Modal>
);

export default ConfirmDialog;
