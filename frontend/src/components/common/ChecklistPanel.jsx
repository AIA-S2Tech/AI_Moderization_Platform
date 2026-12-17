// Shared ChecklistPanel (S3-13, Evidence p4; Artifact p4).
// A list of checkable items. Items marked `required` show a * and are what `isComplete`
// checks. The panel returns the answers as one object, e.g. { relevant: true, provenance: false }.
//
// Props:
//   items      : [{ key, label, required? }]
//   value      : answers object { [key]: boolean } (controlled)
//   onChange   : (answers) => void – gets the whole answers object
//   title      : optional heading, e.g. "Intake checklist"
//   error      : optional message under the list (e.g. "Tick every required item to approve")
//   isReadOnly : show the ticks without letting them change (e.g. a submitted review)
//
// Helper: isChecklistComplete(items, answers) → true when every required item is ticked.
//
// e.g. <ChecklistPanel title="Intake checklist" items={INTAKE_CHECKLIST}
//        value={answers} onChange={setAnswers} />

import React from "react";
import { Box, Checkbox, Stack, Text } from "@chakra-ui/react";

export const isChecklistComplete = (items = [], answers = {}) =>
  items.filter((item) => item.required).every((item) => Boolean(answers[item.key]));

const ChecklistPanel = ({ items = [], value = {}, onChange, title, error, isReadOnly = false, ...rest }) => (
  <Box as="fieldset" border="0" m={0} p={0} minW={0} {...rest}>
    {title && (
      <Text as="legend" fontSize="md" fontWeight="bold" color="text.primary" mb={3}>
        {title}
      </Text>
    )}
    <Stack spacing={3}>
      {items.map((item) => (
        <Checkbox
          key={item.key}
          isChecked={Boolean(value[item.key])}
          isReadOnly={isReadOnly}
          onChange={(e) => onChange && onChange({ ...value, [item.key]: e.target.checked })}
          colorScheme="navy"
          alignItems="flex-start"
        >
          <Text as="span" fontSize="sm" color="text.primary">
            {item.label}
            {item.required && (
              <Text as="span" color="text.alert" ml={1} aria-hidden="true">
                *
              </Text>
            )}
          </Text>
        </Checkbox>
      ))}
    </Stack>
    {error && (
      <Text role="alert" fontSize="sm" color="text.alert" mt={3}>
        {error}
      </Text>
    )}
  </Box>
);

export default ChecklistPanel;
