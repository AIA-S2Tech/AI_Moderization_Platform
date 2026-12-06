// Screen A: Prompt Library (S2-60). Route /methodology/prompts.
// Prompt Management Conceptual Screens, screen 1: the central inventory of controlled
// prompt families – one row per family with its latest version, compatible default
// and lifecycle state. Search by name or ID; filter by workspace, type, owner, state
// and tier. "+ New prompt family" (NewPromptFamilyModal) only for authorized prompt
// authors – creates the family and opens it in Screen B. Opening a row
// goes to Screen B, Prompt Management & Editor (/methodology/prompts/:familyId, S2-61).
// Data comes from services/prompt.service.js (mock now, APIs next sprint).

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Flex, Text } from "@chakra-ui/react";
import { FiBookOpen, FiPlus, FiSearch } from "react-icons/fi";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import EmptyState from "../../components/common/EmptyState";
import SearchInput from "../../components/common/SearchInput";
import FilterSelect from "../../components/common/FilterSelect";
import { useAppToast } from "../../components/common/Toast";
import { ApplicabilityTag, LifecycleStatus, VersionChip } from "../../components/prompts/PromptBadges";
import NewPromptFamilyModal from "../../components/prompts/NewPromptFamilyModal";
import { ROUTES, WORKSPACE_ROUTES } from "../../config/routes";
import { PROMPT_LIFECYCLE, PROMPT_TIERS, PROMPT_TYPES } from "../../config/prompts";
import { getPromptFamilies, getPromptPermissions } from "../../services/prompt.service";

const EMPTY_FILTERS = { capability: "", type: "", owner: "", status: "", tier: "" };

// Screen B – the editor for one family (S2-61).
const familyPath = (familyId) => `${ROUTES.PROMPT_LIBRARY}/${encodeURIComponent(familyId)}`;

const Muted = ({ children = "None" }) => (
  <Text as="span" color="text.muted">
    {children}
  </Text>
);

const COLUMNS = [
  {
    key: "id",
    header: "Prompt ID",
    width: "130px",
    sortable: true,
    render: (f) => (
      <Text as="span" fontWeight="semibold" color="text.primary" whiteSpace="nowrap">
        {f.id}
      </Text>
    ),
  },
  {
    key: "name",
    header: "Prompt family",
    sortable: true,
    render: (f) => (
      <Box minW="200px">
        <Text fontWeight="semibold" color="text.primary">
          {f.name}
        </Text>
        <Text textStyle="caption" noOfLines={2}>
          {f.purpose}
        </Text>
        <Text textStyle="caption" color="text.muted">
          {f.workspace || "Common – all workspaces"}
        </Text>
      </Box>
    ),
  },
  { key: "type", header: "Type", sortable: true },
  { key: "owner", header: "Owner", sortable: true },
  { key: "tierLabel", header: "Tier", sortable: true, sortValue: (f) => f.tier },
  {
    key: "latestVersion",
    header: "Latest",
    render: (f) =>
      f.latestVersion ? (
        <Box>
          <VersionChip version={f.latestVersion} size="sm" />
          <Text textStyle="caption" mt={1} whiteSpace="nowrap">
            {f.versionCount} {f.versionCount === 1 ? "version" : "versions"}
          </Text>
        </Box>
      ) : (
        <Muted />
      ),
  },
  {
    key: "defaultVersion",
    header: "Default",
    render: (f) => (f.defaultVersion ? <VersionChip version={f.defaultVersion} size="sm" /> : <Muted />),
  },
  {
    key: "state",
    header: "State",
    sortable: true,
    render: (f) => (f.state ? <LifecycleStatus status={f.state} size="sm" /> : <Muted>—</Muted>),
  },
  {
    key: "applicability",
    header: "Applicability",
    render: (f) => (f.applicability ? <ApplicabilityTag applicability={f.applicability} size="sm" /> : <Muted>—</Muted>),
  },
];

const PromptLibraryPage = () => {
  const navigate = useNavigate();
  const toast = useAppToast();

  const [families, setFamilies] = useState([]);
  const [allFamilies, setAllFamilies] = useState(null); // unfiltered – owner options and the "no families yet" state
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [isLoading, setIsLoading] = useState(true);
  const [canCreate, setCanCreate] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const requestId = useRef(0);

  // Everything once: owner options, the empty state and the author check.
  useEffect(() => {
    let isMounted = true;
    Promise.all([getPromptFamilies(), getPromptPermissions()])
      .then(([rows, permissions]) => {
        if (!isMounted) return;
        setAllFamilies(rows);
        setCanCreate(Boolean(permissions?.canCreateFamily));
      })
      .catch(() => isMounted && setAllFamilies([]));
    return () => {
      isMounted = false;
    };
  }, []);

  // The table – re-fetched on every search / filter change; only the latest answer is shown.
  useEffect(() => {
    const id = ++requestId.current;
    setIsLoading(true);
    getPromptFamilies({ search, ...filters })
      .then((rows) => id === requestId.current && setFamilies(rows))
      .catch(() => id === requestId.current && toast.error("Could not load the prompt library. Please try again."))
      .finally(() => id === requestId.current && setIsLoading(false));
  }, [search, filters, toast]);

  const ownerOptions = useMemo(
    () => [...new Set((allFamilies || []).map((f) => f.owner).filter(Boolean))].sort(),
    [allFamilies]
  );

  const filterControls = [
    { key: "capability", label: "workspaces", options: WORKSPACE_ROUTES.map((w) => ({ value: w.key, label: w.label })) },
    { key: "type", label: "types", options: PROMPT_TYPES },
    { key: "owner", label: "owners", options: ownerOptions },
    { key: "status", label: "states", options: Object.values(PROMPT_LIFECYCLE) },
    {
      key: "tier",
      label: "tiers",
      options: PROMPT_TIERS.filter((t) => t.active).map((t) => ({ value: String(t.id), label: t.label })),
    },
  ];

  const hasQuery = Boolean(search.trim()) || Object.values(filters).some(Boolean);
  const clearAll = () => {
    setSearch("");
    setFilters(EMPTY_FILTERS);
  };

  // "+ New prompt family": dialog → stable ID + empty Draft v0.1 → Screen B to paste the text.
  const handleNewFamily = () => setIsCreateOpen(true);
  const handleCreated = (family) => navigate(familyPath(family.id));

  const emptyState =
    allFamilies && allFamilies.length === 0 && !hasQuery ? (
      <EmptyState
        icon={FiBookOpen}
        title="No prompt families yet"
        message="Controlled prompts appear here once they are added to the library."
        actionLabel={canCreate ? "New prompt family" : undefined}
        onAction={canCreate ? handleNewFamily : undefined}
      />
    ) : (
      <EmptyState
        icon={FiSearch}
        title="No prompts match your search"
        message="Try another name or prompt ID, or clear the filters."
        actionLabel="Clear search and filters"
        onAction={clearAll}
      />
    );

  return (
    <Box>
      <PageHeader
        title="Prompt Library"
        subtitle="Central inventory of controlled prompt families."
        actions={
          canCreate && (
            <Button leftIcon={<FiPlus />} onClick={handleNewFamily}>
              New prompt family
            </Button>
          )
        }
        mb={6}
      />

      <Card padding={0}>
        <Flex as="form" role="search" onSubmit={(e) => e.preventDefault()} p="cardPadding" gap={3} wrap="wrap" align="center">
          <Box flex={{ base: "1 1 100%", md: "1 1 260px" }} maxW={{ md: "360px" }}>
            <SearchInput
              value={search}
              onSearch={setSearch}
              placeholder="Search by prompt name or ID…"
              aria-label="Search prompts by name or ID"
            />
          </Box>
          {filterControls.map((f) => (
            <Box key={f.key} flex={{ base: "1 1 140px", md: "0 0 auto" }}>
              <FilterSelect
                label={f.label}
                options={f.options}
                value={filters[f.key]}
                onChange={(value) => setFilters((prev) => ({ ...prev, [f.key]: value }))}
                w="100%"
              />
            </Box>
          ))}
          {hasQuery && (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              Clear
            </Button>
          )}
        </Flex>

        <DataTable
          columns={COLUMNS}
          data={families}
          rowKey="id"
          isLoading={isLoading}
          loadingRows={4}
          defaultSort={{ key: "id", direction: "asc" }}
          onRowClick={(f) => navigate(familyPath(f.id))}
          emptyState={emptyState}
          minWidth="1000px"
          ariaLabel="Prompt families"
        />
      </Card>

      <Text textStyle="caption" mt={3}>
        Select a prompt to open its editor and version history. IDs, defaults and lifecycle states are
        illustrative, not publication approvals.
      </Text>

      {canCreate && (
        <NewPromptFamilyModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} onCreated={handleCreated} />
      )}
    </Box>
  );
};

export default PromptLibraryPage;
