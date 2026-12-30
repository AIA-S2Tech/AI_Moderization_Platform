// ScopeVersionCard (S2-24) – one version in Scope history (concept 5):
// "v1.1 Scope expansion", its summary line and status. Active is green, Draft tinted.
//
// Props:
//   version  : from scope.service getScopeVersions()
//   previous : the version before it (none for the first)
//   actions  : optional buttons, e.g. Edit scope on the Draft

import React from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import Card from "../common/Card";
import StatusBadge from "../common/StatusBadge";
import { getScopeSummary } from "../../utils/scopeChanges";

const CARD_STYLES = {
  Active: { bg: "status.success.bg", borderColor: "status.success.border" },
  Draft: { bg: "bg.navTint", borderColor: "border.navy" },
};

const ScopeVersionCard = ({ version, previous, actions, ...rest }) => (
  <Card {...CARD_STYLES[version.status]} {...rest}>
    <Flex justify="space-between" align={{ base: "flex-start", md: "center" }} gap={3} wrap="wrap">
      <Box minW={0}>
        <Text fontWeight="bold" color="text.primary">
          {version.version} {version.title}
        </Text>
        <Text fontSize="sm" color="text.secondary" mt={1}>
          {getScopeSummary(version, previous)}
        </Text>
      </Box>
      <Flex align="center" gap={3} wrap="wrap">
        <StatusBadge status={version.status} />
        {actions}
      </Flex>
    </Flex>
  </Card>
);

export default ScopeVersionCard;
