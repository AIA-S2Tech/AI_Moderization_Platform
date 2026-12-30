// ReviewAuthorizeDialog (S2-26) – what a proposed scope version changes: deliverables
// added / removed, dependency warnings and the impact. Authorize (ConfirmDialog) is shown
// only to LEAD / APPROVER, and not while a required prerequisite is missing (S2-10).
// Mount it only while open.
//
// Props:
//   version      : the Draft version
//   changes      : { added: [name], removed: [name] }
//   dependencies : from scope.service checkScopeDependencies()
//   canAuthorize : signed-in user is LEAD / APPROVER
//   onClose      : () => void
//   onAuthorize  : () => void

import React from "react";
import { Box, Stack, Text } from "@chakra-ui/react";
import Button from "../common/Button";
import ConfirmDialog from "../common/ConfirmDialog";
import Modal from "../common/Modal";
import DependencyCheckPanel from "./DependencyCheckPanel";
import { getScopeImpact } from "../../utils/scopeChanges";

const DeliverableList = ({ title, names }) => (
  <Box>
    <Text fontWeight="bold" color="text.primary">
      {title} ({names.length})
    </Text>
    {names.length > 0 ? (
      <Box as="ul" pl={5} mt={1}>
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </Box>
    ) : (
      <Text mt={1}>None</Text>
    )}
  </Box>
);

const ReviewAuthorizeDialog = ({ version, changes, dependencies, canAuthorize, onClose, onAuthorize }) => {
  const title = `Review & authorize ${version.version}`;
  const content = (
    <Stack spacing={4}>
      <DeliverableList title="Deliverables added" names={changes.added} />
      <DeliverableList title="Deliverables removed" names={changes.removed} />
      <DependencyCheckPanel
        missing={dependencies.missing}
        satisfied={dependencies.satisfied}
        hasSelection={version.deliverableIds.length > 0}
      />
      <Text>
        <Text as="span" fontWeight="bold" color="text.primary">
          Impact:
        </Text>{" "}
        {getScopeImpact(changes)}
      </Text>
    </Stack>
  );

  if (canAuthorize && !dependencies.blocking) {
    return (
      <ConfirmDialog
        isOpen
        onClose={onClose}
        onConfirm={onAuthorize}
        title={title}
        message={content}
        confirmLabel="Authorize"
      />
    );
  }
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {content}
    </Modal>
  );
};

export default ReviewAuthorizeDialog;
