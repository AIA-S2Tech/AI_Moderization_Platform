// UI Kit showcase page – /dev/ui-kit (T-07).
// Internal page that shows every shared component in all its variants.
// Used for PR review and for component testing. Not part of the product.
//
// Adding your component:
//   1. Create demos/<Component>Demo.jsx (copy an existing demo as a starting point).
//   2. Add one line to the `demos` list below.
// Keeping each demo in its own file means developers don't edit the same lines.

import React from "react";
import { Box, Flex, Link, Text } from "@chakra-ui/react";
import PageHeader from "../../../components/common/PageHeader";
import ButtonDemo from "./demos/ButtonDemo";
import FormFieldsDemo from "./demos/FormFieldsDemo";
import StatusBadgeDemo from "./demos/StatusBadgeDemo";
import CardDemo from "./demos/CardDemo";
import TabsDemo from "./demos/TabsDemo";
import DataTableDemo from "./demos/DataTableDemo";
import ScopeCheckboxTreeDemo from "./demos/ScopeCheckboxTreeDemo";
import ScopeWorkspaceCardDemo from "./demos/ScopeWorkspaceCardDemo";
import RepositoryPanelDemo from "./demos/RepositoryPanelDemo";
import WorkspaceHeaderDemo from "./demos/WorkspaceHeaderDemo";
import WorkspaceComponentsDemo from "./demos/WorkspaceComponentsDemo";
import MethodologyWorkspaceTemplateDemo from "./demos/MethodologyWorkspaceTemplateDemo";
import DashboardComponentsDemo from "./demos/DashboardComponentsDemo";
import WizardStepperDemo from "./demos/WizardStepperDemo";
import DependencyCheckPanelDemo from "./demos/DependencyCheckPanelDemo";
import RepoBadgesDemo from "./demos/RepoBadgesDemo";
import ReviewComponentsDemo from "./demos/ReviewComponentsDemo";
import ArtifactReviewFieldsDemo from "./demos/ArtifactReviewFieldsDemo";
import TraceabilityPanelDemo from "./demos/TraceabilityPanelDemo";

const demos = [
  { id: "button", label: "Button", Component: ButtonDemo },
  { id: "form-fields", label: "Form fields", Component: FormFieldsDemo },
  { id: "status-badge", label: "StatusBadge", Component: StatusBadgeDemo },
  { id: "card", label: "Card / SectionCard / PageHeader", Component: CardDemo },
  { id: "tabs", label: "Tabs", Component: TabsDemo },
  { id: "data-table", label: "DataTable", Component: DataTableDemo },
  { id: "scope-checkbox-tree", label: "ScopeCheckboxTree", Component: ScopeCheckboxTreeDemo },
  { id: "scope-workspace-card", label: "ScopeWorkspaceCard", Component: ScopeWorkspaceCardDemo },
  { id: "repository-panel", label: "RepositoryPanel", Component: RepositoryPanelDemo },
  { id: "workspace-header", label: "WorkspaceHeader", Component: WorkspaceHeaderDemo },
  { id: "workspace-components", label: "Workspace components", Component: WorkspaceComponentsDemo },
  { id: "methodology-workspace-template", label: "MethodologyWorkspaceTemplate", Component: MethodologyWorkspaceTemplateDemo },
  { id: "dashboard-components", label: "Dashboard components", Component: DashboardComponentsDemo },
  { id: "wizard-stepper", label: "WizardStepper", Component: WizardStepperDemo },
  { id: "dependency-check-panel", label: "DependencyCheckPanel", Component: DependencyCheckPanelDemo },
  { id: "repo-badges", label: "RepoStatusBadge / DisplayIdChip", Component: RepoBadgesDemo },
  { id: "review-components", label: "ChecklistPanel / ReasonDialog / HistoryTimeline", Component: ReviewComponentsDemo },
  { id: "artifact-review-fields", label: "ReviewerMultiSelect / RecommendationSelect", Component: ArtifactReviewFieldsDemo },
  { id: "traceability-panel", label: "TraceabilityPanel", Component: TraceabilityPanelDemo },
];

const UiKitPage = () => (
  // Page width and padding come from AppShell (wrapped in by ProtectedRoute).
  <Box>
    <PageHeader
      title="UI Kit"
      subtitle="Every shared component in all its variants – for review and testing."
      mb={6}
    />

    {/* Jump links */}
    <Flex as="nav" aria-label="Components" wrap="wrap" gap={2} mb={6}>
      <Text textStyle="label" alignSelf="center" mr={1}>
        Jump to:
      </Text>
      {demos.map((d) => (
        <Link
          key={d.id}
          href={`#${d.id}`}
          fontSize="sm"
          px={3}
          py={1}
          bg="bg.surface"
          border="1px solid"
          borderColor="border.default"
          borderRadius="full"
          _hover={{ bg: "bg.navTint", textDecoration: "none" }}
        >
          {d.label}
        </Link>
      ))}
    </Flex>

    <Flex direction="column" gap="sectionGap">
      {demos.map(({ id, Component }) => (
        <Component key={id} />
      ))}
    </Flex>
  </Box>
);

export default UiKitPage;
