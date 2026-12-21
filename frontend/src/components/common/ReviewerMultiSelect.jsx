// Shared ReviewerMultiSelect (S3-30, Artifact p3).
// Pick one or more authorized project reviewers. The list stays open while ticking names;
// the field shows the chosen names. Keyboard: Enter / Space / ↓ open, ↑ ↓ move,
// Enter / Space tick, Esc closes.
// The page passes only the reviewers authorized for the project; this component does not check.
//
// Props:
//   options     : [{ value, label }] – user id and name
//   value       : array of selected user ids (controlled)
//   onChange    : (ids) => void – gets the whole array
//   placeholder : shown when nobody is selected
//   label, helpText, error, isRequired, isDisabled, isReadOnly, id, ...rest – see FormField
//
// Example:
//   <ReviewerMultiSelect isRequired options={reviewers} value={reviewerIds}
//                        onChange={setReviewerIds} error={errors.reviewers} />

import React from "react";
import {
  Button,
  Menu,
  MenuButton,
  MenuItemOption,
  MenuList,
  MenuOptionGroup,
  Text,
  forwardRef,
  useFormControl,
  useFormControlContext,
} from "@chakra-ui/react";
import { FiChevronDown } from "react-icons/fi";
import FormField, { FIELD_STYLES } from "./FormField";

// Chakra's menu gives its button an id of its own; the label needs the field's id.
const FieldButton = forwardRef(({ fieldId, ...rest }, ref) => <Button ref={ref} {...rest} id={fieldId} />);

// The field itself. Inside FormField, so it picks up the label, help, error and states.
const ReviewerMenu = ({ options, value, onChange, placeholder }) => {
  const { labelId } = useFormControlContext();
  const { id, disabled, readOnly, "aria-invalid": invalid, "aria-describedby": describedBy } = useFormControl({});
  const names = options.filter((o) => value.includes(o.value)).map((o) => o.label);

  return (
    <Menu closeOnSelect={false} matchWidth>
      <MenuButton
        as={FieldButton}
        variant="unstyled"
        fieldId={id}
        isDisabled={disabled || readOnly}
        aria-labelledby={`${labelId} ${id}`} // reads the label, then the chosen names
        aria-describedby={describedBy}
        data-invalid={invalid ? "" : undefined}
        rightIcon={readOnly ? undefined : <FiChevronDown aria-hidden="true" />}
        display="flex"
        w="100%"
        h="auto"
        minH={10}
        px={4}
        py="7px" // same height as Select with one line
        border="1px solid"
        fontWeight="normal"
        textAlign="left"
        whiteSpace="normal"
        overflowWrap="anywhere"
        {...FIELD_STYLES}
        color={names.length ? "text.primary" : "text.muted"}
        _disabled={{
          ...FIELD_STYLES._disabled,
          // Read-only keeps the names readable; disabled greys them out.
          color: readOnly && names.length ? "text.primary" : "text.muted",
          cursor: readOnly ? "default" : "not-allowed",
        }}
      >
        {names.length ? names.join(", ") : placeholder}
      </MenuButton>
      <MenuList
        minW={0}
        maxH="240px"
        overflowY="auto"
        zIndex="dropdown"
        onKeyDown={(e) => {
          if (e.key === "Escape") e.stopPropagation(); // close the list, not a surrounding modal
        }}
      >
        {options.length ? (
          <MenuOptionGroup type="checkbox" value={value} onChange={onChange}>
            {options.map((o) => (
              <MenuItemOption key={o.value} value={o.value} fontSize="sm" overflowWrap="anywhere">
                {o.label}
              </MenuItemOption>
            ))}
          </MenuOptionGroup>
        ) : (
          <Text px={3} py={2} textStyle="caption">
            No authorized reviewers in this project
          </Text>
        )}
      </MenuList>
    </Menu>
  );
};

const ReviewerMultiSelect = ({
  label = "Reviewer(s)",
  options = [],
  value = [],
  onChange,
  placeholder = "Select authorized project reviewer(s)",
  ...rest
}) => (
  <FormField label={label} {...rest}>
    <ReviewerMenu options={options} value={value} onChange={onChange} placeholder={placeholder} />
  </FormField>
);

export default ReviewerMultiSelect;
