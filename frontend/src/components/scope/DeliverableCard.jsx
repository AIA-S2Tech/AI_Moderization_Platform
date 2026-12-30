// DeliverableCard (S2-13).
// One project deliverable on a workspace's Deliverables tab (Project Scope concept 4):
//   in scope     : name + status (Not Started / In Progress / Complete)
//   out of scope : greyed, "Out of Scope" + "Generation disabled" – still listed so the
//                  full methodology stays visible, never confused with Not Started.
//
// Props:
//   name    : deliverable name, e.g. "Modernization Assessment"
//   status  : Not Started | In Progress | Complete (ignored when out of scope)
//   inScope : false → greyed out-of-scope card
//   ...rest : props for the Card
//
// Example:
//   <DeliverableCard name="Modernization Prioritization Matrix" inScope={false} />

import React from "react";
import { Flex, Text } from "@chakra-ui/react";
import Card from "../common/Card";
import StatusBadge from "../common/StatusBadge";

const DeliverableCard = ({ name, status = "Not Started", inScope = true, ...rest }) => (
  <Card
    as="li"
    listStyleType="none"
    px={4}
    py={3}
    bg={inScope ? "bg.surface" : "bg.subtle"}
    boxShadow={inScope ? "card" : "none"}
    {...rest}
  >
    <Flex justify="space-between" align="center" gap={3} wrap="wrap">
      <Text fontSize="sm" fontWeight="semibold" color={inScope ? "text.primary" : "text.muted"}>
        {name}
      </Text>
      {inScope ? (
        <StatusBadge status={status} size="sm" />
      ) : (
        <Flex align="center" gap={2}>
          <StatusBadge status="Out of Scope" size="sm" />
          <Text as="span" textStyle="caption" color="text.muted">
            Generation disabled
          </Text>
        </Flex>
      )}
    </Flex>
  </Card>
);

export default DeliverableCard;
