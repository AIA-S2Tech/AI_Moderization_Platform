// CertifiedInputSelector (S3-75, Certified p3 "Knowledge reuse").
// In the approved-action run panel: lists the eligible certified versions (current ones –
// superseded and withdrawn versions are not offered), lets the user select them as inputs
// and shows the exact version of each that will be recorded with the run.
// Certified knowledge supplements the original evidence; it does not replace it.
//
// Props:
//   items       : [{ id, name, version, area }] – eligible certified versions; version is
//                 the plain number ("1.0")
//   selectedIds : ids of the selected items
//   onChange    : (ids) => void
//   isLoading   : optional – the list is loading
//   error       : optional – the list could not be loaded (message shown)
//   isDisabled  : optional – e.g. while the run is blocked
//
// e.g. <CertifiedInputSelector items={items} selectedIds={ids} onChange={setIds} />

import React from "react";
import { Box, Checkbox, CheckboxGroup, Flex, Spinner, Stack, Text } from "@chakra-ui/react";

export const CERTIFIED_INPUT_NOTE = "Certified knowledge supplements original evidence.";

const CertifiedInputSelector = ({ items = [], selectedIds = [], onChange, isLoading = false, error = null, isDisabled = false }) => {
  const selected = items.filter((item) => selectedIds.includes(String(item.id)));

  return (
    <Box>
      <Text fontSize="sm" color="text.secondary" mb={3}>
        {CERTIFIED_INPUT_NOTE}
      </Text>

      {isLoading && (
        <Flex align="center" gap={2} role="status">
          <Spinner size="sm" color="brand.primary" />
          <Text fontSize="sm">Loading certified versions…</Text>
        </Flex>
      )}

      {!isLoading && error && (
        <Text fontSize="sm" color="text.alert" role="alert">
          Couldn't load the certified versions. {error}
        </Text>
      )}

      {!isLoading && !error && !items.length && (
        <Text fontSize="sm" color="text.secondary">
          No certified versions are available in this project yet.
        </Text>
      )}

      {!isLoading && !error && items.length > 0 && (
        <>
          <CheckboxGroup value={selectedIds} onChange={(ids) => onChange(ids.map(String))} isDisabled={isDisabled}>
            <Stack
              spacing={0}
              border="1px solid"
              borderColor="border.default"
              borderRadius="lg"
              maxH="220px"
              overflowY="auto"
              aria-label="Certified versions"
            >
              {items.map((item, index) => (
                <Box key={item.id} px={3} py={2} borderTop={index ? "1px solid" : "none"} borderColor="border.default">
                  <Checkbox value={String(item.id)} alignItems="flex-start">
                    <Text as="span" display="block" fontSize="sm" fontWeight="medium" color="text.primary">
                      {item.name}
                    </Text>
                    <Text as="span" display="block" fontSize="xs" color="text.muted">
                      Version {item.version}
                      {item.area ? ` | ${item.area}` : ""}
                    </Text>
                  </Checkbox>
                </Box>
              ))}
            </Stack>
          </CheckboxGroup>

          <Box mt={3}>
            <Text fontSize="xs" color="text.muted">
              Recorded with the run
            </Text>
            {selected.length ? (
              <Stack as="ul" spacing={0} pl={4} fontSize="sm" color="text.primary" aria-label="Recorded certified versions">
                {selected.map((item) => (
                  <Text as="li" key={item.id}>
                    {item.name} v{item.version}
                  </Text>
                ))}
              </Stack>
            ) : (
              <Text fontSize="sm" color="text.primary">
                No certified input selected
              </Text>
            )}
          </Box>
        </>
      )}
    </Box>
  );
};

export default CertifiedInputSelector;
