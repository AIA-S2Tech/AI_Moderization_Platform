// MethodologyWorkspaceTemplate (T-17).
// The whole workspace page for one capability:
//   PageHeader (number circle, title, subtitle)
//   Card: WorkspaceHeader + Tabs (Overview, Deliverables, Actions, Artifacts, Evidence, SME Tasks, Issues)
//     Overview     → WorkspaceOverviewTab (T-18)
//     Deliverables → WorkspaceDeliverablesTab (S2-13): in-scope / out-of-scope deliverables
//     Actions    → ApprovedActionsPanel (left) + RecentArtifactsTable (right), RunHistoryPanel
//                  (?action=<id> in the URL shows only that action's runs – opened from a
//                  Project Prompt Assignments row)
//                  (execution history + run details, S2-65), SummaryStatsRow (bottom)
//     Artifacts / Evidence → RepositoryPanel, compact, filtered to this capability (T-19)
//     SME Tasks / Issues   → EmptyState placeholder (T-20)
// A workspace with no deliverables in the project scope still opens (e.g. from a
// bookmarked URL) but read-only (S2-34): a banner, approved actions and the upload /
// new folder buttons disabled. Existing artifacts and evidence stay visible.
// It takes only a capability id – titles, theme, actions, stats and tabs come from
// config/workspaces.js and the numbers from services/workspace.service.js (workspace
// API, S2-18 – including whether it is out of scope and which actions are disabled).
// No capability-specific code in here: a workspace page is just
//   <MethodologyWorkspaceTemplate workspaceId="legacyDiscovery" />
//
// Props:
//   workspaceId       : workspace key, e.g. "legacyDiscovery" (WORKSPACE_KEYS)
//   menuItems         : optional ⋮ menu items for the WorkspaceHeader [{ label, onClick }]
//   defaultTab        : tab shown first (default "actions", as in the mockups)
//   syncTabWithUrl    : keep the open tab in the URL (?tab=evidence) – default true
//   onRepositoryAction: optional (repositoryKey, actionId) => void – called when the header
//                       button of the Artifacts / Evidence panels is clicked. The button
//                       itself already works: it opens the same modal as the repository
//                       page ("+ New Folder" → NewFolderModal, "+ Upload Evidence" →
//                       UploadEvidenceModal) and the tab's list reloads after a save.
//   ...rest           : props for the outer box

import React, { useCallback, useEffect, useState } from "react";
import { Box, Flex, Grid, Link, Text } from "@chakra-ui/react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { FiSlash } from "react-icons/fi";
import PageHeader from "../common/PageHeader";
import Card from "../common/Card";
import Tabs from "../common/Tabs";
import EmptyState from "../common/EmptyState";
import RepositoryPanel from "../repository/RepositoryPanel";
import NewFolderModal from "../repository/NewFolderModal";
import UploadEvidenceModal from "../repository/UploadEvidenceModal";
import WorkspaceHeader from "./WorkspaceHeader";
import WorkspaceOverviewTab from "./WorkspaceOverviewTab";
import WorkspaceDeliverablesTab from "./WorkspaceDeliverablesTab";
import ApprovedActionsPanel from "./ApprovedActionsPanel";
import RecentArtifactsTable from "./RecentArtifactsTable";
import SummaryStatsRow from "./SummaryStatsRow";
import RunHistoryPanel from "./RunHistoryPanel";
import { DEFAULT_WORKSPACE_TAB, WORKSPACE_TABS, getWorkspaceConfig } from "../../config/workspaces";
import { getWorkspace } from "../../services/workspace.service";
import { ROUTES } from "../../config/routes";

const MethodologyWorkspaceTemplate = ({
  workspaceId,
  menuItems = [],
  defaultTab = DEFAULT_WORKSPACE_TAB,
  syncTabWithUrl = true,
  onRepositoryAction,
  ...rest
}) => {
  const config = getWorkspaceConfig(workspaceId);
  // ?action=<id>: the execution history shows only that action (Prompt Assignments row click).
  const [searchParams, setSearchParams] = useSearchParams();
  const historyActionId = searchParams.get("action");
  const showAllRuns = () =>
    setSearchParams(
      (params) => {
        params.delete("action");
        return params;
      },
      { replace: true }
    );

  // ── Live data ───────────────────────────────────────────────────────
  const [workspace, setWorkspace] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!config) return undefined;
    let isCurrent = true; // ignore a slow response after switching workspace
    setLoadError(null);
    getWorkspace(workspaceId)
      .then((data) => isCurrent && setWorkspace(data))
      .catch((err) => isCurrent && setLoadError(err));
    return () => {
      isCurrent = false;
    };
  }, [config, workspaceId, reloadCount]);

  // After an approved action runs: reload quietly (the current data stays on screen
  // until the new data arrives) so Recent Artifacts shows the new artifact.
  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  // ── Artifacts / Evidence header button → the repository modals ──────
  // openModal: the action id from config/repositories.js ("upload" | "new-folder")
  const [openModal, setOpenModal] = useState(null);
  // Changing it makes the panel load its list again (after an upload / new folder).
  const [repositoryRefresh, setRepositoryRefresh] = useState(0);
  const closeModal = () => setOpenModal(null);
  const refreshRepository = () => setRepositoryRefresh((n) => n + 1);

  const handleRepositoryAction = (repositoryKey, actionId) => {
    setOpenModal(actionId);
    if (onRepositoryAction) onRepositoryAction(repositoryKey, actionId);
  };

  if (!config) return null;

  // Skeletons only until this workspace's data is here – never the previous
  // workspace's data while switching, and no flicker on a reload.
  const data = workspace && workspace.id === workspaceId ? workspace : null;
  const showLoading = !data && !loadError;

  // Project scope (S2-34): out of scope → read-only. Until the data is here nothing can
  // run (disabledActions null) – the API still checks the scope on run.
  const isReadOnly = Boolean(data && data.isOutOfScope);
  const disabledActions = data ? data.disabledActions || {} : null;

  // ── Tab content, by tab type (config/workspaces.js WORKSPACE_TABS) ───
  const renderTab = (tab) => {
    switch (tab.type) {
      case "overview":
        return (
          <Box p="cardPadding">
            <WorkspaceOverviewTab workspaceId={workspaceId} workspace={data} isLoading={showLoading} />
          </Box>
        );

      case "deliverables":
        return (
          <Box p="cardPadding">
            <WorkspaceDeliverablesTab
              workspaceId={workspaceId}
              artifacts={data ? data.recentArtifacts : []}
              isLoading={showLoading}
              onActionComplete={reload}
              isReadOnly={isReadOnly}
              disabledActions={disabledActions}
            />
          </Box>
        );

      case "actions":
        return (
          <>
            <Grid templateColumns={{ base: "1fr", lg: "minmax(260px, 1fr) 2fr" }} gap={6} p="cardPadding">
              <ApprovedActionsPanel
                workspaceId={workspaceId}
                onActionComplete={reload}
                isReadOnly={isReadOnly}
                disabledActions={disabledActions}
              />
              <RecentArtifactsTable
                artifacts={data ? data.recentArtifacts : []}
                isLoading={showLoading}
              />
            </Grid>
            {/* Screen D part 2 (S2-65): runs of this workspace's actions, with run details */}
            <Box px="cardPadding" pb="cardPadding">
              <RunHistoryPanel
                workspaceId={workspaceId}
                actionId={historyActionId}
                onShowAllRuns={showAllRuns}
                refreshKey={reloadCount}
                isReadOnly={isReadOnly}
                disabledActions={disabledActions}
                onRunComplete={reload}
              />
            </Box>
            <Box borderTop="1px solid" borderColor="border.default">
              <SummaryStatsRow
                workspaceId={workspaceId}
                values={data ? data.summary : {}}
                isLoading={showLoading}
                border="none"
                boxShadow="none"
              />
            </Box>
          </>
        );

      case "repository":
        return (
          <Box p="cardPadding">
            <RepositoryPanel
              repository={tab.repository}
              capability={workspaceId}
              compact
              showTabs={false}
              onAction={(actionId) => handleRepositoryAction(tab.repository, actionId)}
              isActionDisabled={isReadOnly}
              refreshKey={repositoryRefresh}
            />
          </Box>
        );

      case "placeholder":
      default:
        return <EmptyState icon={tab.icon} title={tab.title} message={tab.message} />;
    }
  };

  const tabs = WORKSPACE_TABS.map((tab) => ({ id: tab.id, label: tab.label, content: renderTab(tab) }));

  return (
    <Box {...rest}>
      <PageHeader
        number={config.number}
        tone={config.theme}
        title={config.pageTitle}
        subtitle={config.subtitle}
        mb={6}
      />

      {isReadOnly && (
        <Flex
          role="status"
          align="flex-start"
          gap={3}
          mb={6}
          px={4}
          py={3}
          bg="status.warning.bg"
          color="status.warning.fg"
          border="1px solid"
          borderColor="status.warning.border"
          borderRadius="xl"
        >
          <Box as={FiSlash} mt="3px" flexShrink={0} aria-hidden="true" />
          <Text fontSize="sm">
            <Text as="span" fontWeight="semibold">
              Out of scope – read only.
            </Text>{" "}
            This workspace is not in the project's active scope, so actions and uploads are disabled. Existing
            artifacts and evidence are still available. To include it, change the{" "}
            <Link as={RouterLink} to={ROUTES.PROJECT_SCOPE} textDecoration="underline" fontWeight="semibold">
              project scope
            </Link>
            .
          </Text>
        </Flex>
      )}

      <Card padding={0} overflow="hidden">
        <WorkspaceHeader
          title={config.title}
          // Out of scope: same label as on Home (S2-11), no completion %.
          status={isReadOnly ? "Out of Scope" : data && data.status}
          percentComplete={data && !isReadOnly ? data.percentComplete : null}
          isLoading={showLoading}
          menuItems={menuItems}
        />

        {loadError ? (
          <EmptyState
            title="Couldn't load this workspace"
            message="Please try again."
            actionLabel="Retry"
            onAction={() => setReloadCount((n) => n + 1)}
          />
        ) : (
          // key: a new workspace starts again on the default tab
          <Tabs
            key={workspaceId}
            tabs={tabs}
            accent={config.theme}
            defaultValue={defaultTab}
            syncWithUrl={syncTabWithUrl}
            panelPadding={0}
            tabListProps={{ borderTop: "1px solid", borderTopColor: "border.default" }}
          />
        )}
      </Card>

      {/* Same modals as the repository pages (T-59, T-62) */}
      <UploadEvidenceModal
        isOpen={openModal === "upload"}
        onClose={closeModal}
        onUploaded={refreshRepository}
        capability={workspaceId}
      />
      <NewFolderModal isOpen={openModal === "new-folder"} onClose={closeModal} onCreated={refreshRepository} />
    </Box>
  );
};

export default MethodologyWorkspaceTemplate;
