// Certify dialog (S3-74, Artifact p5-p6).
// The project lead certifies one Reviewed, not Escalated artifact version: validation record,
// approved use and limitations. The approver (the signed-in user) and the date are set by
// the system. The confirmation states that only this exact version becomes certified and
// revisions do not inherit approval.
//
// Props:
//   isOpen, onClose : modal state
//   artifact        : from getArtifact (id, versionId, displayId, version)
//   onCertified     : optional (updatedArtifact) => void after the version is certified
//
// e.g. <CertifyDialog isOpen={dlg.isOpen} onClose={dlg.onClose} artifact={artifact} onCertified={reload} />

import React, { useEffect, useState } from "react";
import { Box, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import Button from "../common/Button";
import FormField, { FIELD_STYLES } from "../common/FormField";
import Modal from "../common/Modal";
import { useAppToast } from "../common/Toast";
import { CERTIFY_TEXT } from "../../config/artifacts";
import { certifyArtifact } from "../../services/artifact.service";

const FORM_ID = "certify-form";
const EMPTY_FORM = { validationRecord: "", approvedUse: "", limitations: "" };

const ReadOnlyItem = ({ label, value }) => (
  <Box>
    <Text textStyle="label">{label}</Text>
    <Text fontSize="sm" color="text.secondary" mt={1}>
      {value}
    </Text>
  </Box>
);

const CertifyDialog = ({ isOpen, onClose, artifact, onCertified }) => {
  const toast = useAppToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY_FORM);
    setErrors({});
    setSaveError("");
  }, [isOpen]);

  if (!artifact) return null;

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.validationRecord.trim()) next.validationRecord = "Enter the validation record";
    if (!form.approvedUse.trim()) next.approvedUse = "Enter the approved use";
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setIsSaving(true);
    setSaveError("");
    try {
      const updated = await certifyArtifact({
        artifactId: artifact.id,
        versionId: artifact.versionId,
        ...form,
      });
      toast.success(`${artifact.displayId} v${artifact.version} certified`);
      onCertified?.(updated);
      onClose();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const footer = (
    <>
      <Button variant="outline" onClick={onClose} isDisabled={isSaving}>
        Cancel
      </Button>
      <Button type="submit" form={FORM_ID} isLoading={isSaving} loadingText="Certifying…">
        Certify version
      </Button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Certify: ${artifact.displayId} v${artifact.version}`}
      size="2xl"
      footer={footer}
    >
      <Stack as="form" id={FORM_ID} noValidate onSubmit={handleSubmit} spacing={4}>
        <FormField label="Validation record" isRequired error={errors.validationRecord}>
          <Textarea
            {...FIELD_STYLES}
            rows={3}
            value={form.validationRecord}
            onChange={(e) => setField("validationRecord", e.target.value)}
          />
        </FormField>

        <FormField label="Approved use" isRequired error={errors.approvedUse}>
          <Textarea
            {...FIELD_STYLES}
            rows={2}
            value={form.approvedUse}
            onChange={(e) => setField("approvedUse", e.target.value)}
          />
        </FormField>

        <FormField label="Limitations (optional)">
          <Textarea
            {...FIELD_STYLES}
            rows={2}
            value={form.limitations}
            onChange={(e) => setField("limitations", e.target.value)}
          />
        </FormField>

        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
          <ReadOnlyItem label="Approver" value="You (set by the system)" />
          <ReadOnlyItem label="Certification date" value="Today (set by the system)" />
        </SimpleGrid>

        <Box p={3} borderRadius="md" bg="bg.subtle" border="1px solid" borderColor="border.default">
          <Text fontSize="sm" color="text.primary" fontWeight="medium">
            {CERTIFY_TEXT.confirmation(artifact.version)}
          </Text>
        </Box>

        {saveError && (
          <Text role="alert" fontSize="sm" color="text.alert">
            Could not certify: {saveError}
          </Text>
        )}
      </Stack>
    </Modal>
  );
};

export default CertifyDialog;
