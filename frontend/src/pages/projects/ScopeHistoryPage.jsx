// Screen 5: Project Scope Change & History (S2-24). Project Scope concept, screen 5.
// Route: Project Settings › Scope History (/admin/settings/scope-history).
//   Scope history      – one card per version; summary line and status.
//   Proposal (Draft)   – reason for change, requested / authorized by, impact.
//   Edit scope         – opens Screen 2 in change mode to edit the draft's scope.
//   Review & authorize – dialog (S2-26); authorizing makes the draft the Active scope.
// Data comes from services/scope.service.js – the scope APIs (S2-36). After authorizing,
// Home shows the new scope the next time it opens (it loads fresh data from the API).

import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Flex, SimpleGrid, Skeleton, Stack, Text, useDisclosure } from "@chakra-ui/react";
import { FiAlertCircle } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import SectionCard from "../../components/common/SectionCard";
import Button from "../../components/common/Button";
import TextInput from "../../components/common/TextInput";
import EmptyState from "../../components/common/EmptyState";
import { useAppToast } from "../../components/common/Toast";
import ScopeVersionCard from "../../components/scope/ScopeVersionCard";
import ReviewAuthorizeDialog from "../../components/scope/ReviewAuthorizeDialog";
import { ROUTES } from "../../config/routes";
import { canAuthorizeScope } from "../../config/scope";
import { getScopeChanges, getScopeImpact } from "../../utils/scopeChanges";
import { formatDateMedium } from "../../utils/date";
import {
  authorizeScopeVersion,
  checkScopeDraftDependencies,
  getScopeVersions,
  saveScopeProposal,
} from "../../services/scope.service";

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.user || null;
  } catch {
    return null;
  }
};

// Signed-in user's name – recorded as "Authorized by".
const getUserName = (user) =>
  `${user?.profile?.first_name || ""} ${user?.profile?.last_name || ""}`.trim() || user?.email || "";

const ScopeHistoryPage = () => {
  const navigate = useNavigate();
  const toast = useAppToast();
  const reviewDialog = useDisclosure();
  const user = getStoredUser();

  const [versions, setVersions] = useState(null); // null until loaded
  const [loadError, setLoadError] = useState(false);
  const [reason, setReason] = useState("");
  const [dependencies, setDependencies] = useState(null);
  const [busy, setBusy] = useState(""); // "save" | "review" | "authorize"

  const load = useCallback(async () => {
    const list = await getScopeVersions();
    setVersions(list);
    setReason(list.find((v) => v.status === "Draft")?.reason || "");
  }, []);

  // First load, and "Try again" after a failed load.
  const loadHistory = useCallback(() => {
    setLoadError(false);
    setVersions(null);
    load().catch(() => setLoadError(true));
  }, [load]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const draft = versions?.find((v) => v.status === "Draft");
  const active = versions?.find((v) => v.status === "Active");
  const changes = getScopeChanges(draft?.deliverableIds, active?.deliverableIds);

  const run = async (action, work) => {
    if (busy) return;
    setBusy(action);
    try {
      await work();
    } catch (e) {
      toast.error(e?.message || "Something went wrong. Please try again.");
    } finally {
      setBusy("");
    }
  };

  const handleSave = () =>
    run("save", async () => {
      await saveScopeProposal(draft.id, { reason });
      await load();
      toast.success("Proposal saved");
    });

  const handleReview = () =>
    run("review", async () => {
      setDependencies(await checkScopeDraftDependencies(draft.deliverableIds));
      reviewDialog.onOpen();
    });

  const handleAuthorize = () =>
    run("authorize", async () => {
      const authorized = await authorizeScopeVersion(draft.id, { authorizedBy: getUserName(user) });
      reviewDialog.onClose();
      await load();
      toast.success(`Scope ${authorized.version} is now active`);
    });

  return (
    <Stack spacing={6}>
      <PageHeader
        title="Project Scope Change & History"
        subtitle="Review proposed changes and retain the approved scope baseline."
      />

      <SectionCard title="Scope history">
        <Stack spacing={4}>
          {loadError && (
            <EmptyState
              icon={FiAlertCircle}
              title="Couldn't load the scope history"
              message="Something went wrong while loading the scope versions."
              actionLabel="Try again"
              onAction={loadHistory}
            />
          )}
          {!versions && !loadError && [1, 2, 3].map((n) => <Skeleton key={n} h="76px" borderRadius="xl" />)}
          {versions?.map((version, index) => (
            <ScopeVersionCard
              key={version.id}
              version={version}
              previous={versions[index - 1]}
              actions={
                version.status === "Draft" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(ROUTES.PROJECT_SCOPE)}
                    isDisabled={Boolean(busy)}
                  >
                    Edit scope
                  </Button>
                )
              }
            />
          ))}
        </Stack>
      </SectionCard>

      {draft && (
        <SectionCard title={`${draft.version} ${draft.title}`}>
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <TextInput label="Reason for change" value={reason} onChange={(e) => setReason(e.target.value)} />
            <TextInput
              label="Effective date"
              value={formatDateMedium(draft.effectiveDate, "Pending authorization")}
              isReadOnly
            />
          </SimpleGrid>
          <Text fontSize="sm" color="text.secondary" mt={4}>
            Requested by: {draft.requestedBy} | Authorized by: {draft.authorizedBy || "Pending"}
          </Text>
          <Text fontSize="sm" color="text.secondary" mt={1}>
            Impact: {getScopeImpact(changes)}
          </Text>
          <Flex justify="flex-end" gap={3} wrap="wrap" mt={4}>
            <Button
              variant="outline"
              onClick={handleSave}
              isLoading={busy === "save"}
              loadingText="Saving…"
              isDisabled={Boolean(busy)}
            >
              Save proposal
            </Button>
            <Button onClick={handleReview} isLoading={busy === "review"} isDisabled={Boolean(busy)}>
              Review & authorize
            </Button>
          </Flex>
        </SectionCard>
      )}

      {draft && dependencies && reviewDialog.isOpen && (
        <ReviewAuthorizeDialog
          version={draft}
          changes={changes}
          dependencies={dependencies}
          canAuthorize={canAuthorizeScope(user)}
          onClose={reviewDialog.onClose}
          onAuthorize={handleAuthorize}
        />
      )}
    </Stack>
  );
};

export default ScopeHistoryPage;
