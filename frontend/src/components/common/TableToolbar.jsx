import React, { useCallback, useState } from "react";
import { Box, Flex, Icon, Menu, MenuButton, MenuItem, MenuList } from "@chakra-ui/react";
import { FiFilter } from "react-icons/fi";
import Button from "./Button";
import SearchInput from "./SearchInput";
import FilterSelect from "./FilterSelect";

const emptyFilters = (filters) =>
  filters.reduce((acc, f) => ({ ...acc, [f.key]: "" }), {});

const TableToolbar = ({
  filters = [],
  onChange,
  searchPlaceholder = "Search…",
  initialState,
  ...rest
}) => {
  const [state, setState] = useState(() => ({
    search: initialState?.search || "",
    filters: { ...emptyFilters(filters), ...(initialState?.filters || {}) },
  }));

  const update = useCallback(
    (next) => {
      setState(next);
      onChange?.(next);
    },
    [onChange]
  );

  const handleSearch = useCallback(
    (search) => update({ ...state, search }),
    [state, update]
  );

  // Filter icon menu (BUG-006): "Clear filters" sets every selected dropdown back to "All".
  // The search stays.
  const handleClearFilters = () => update({ ...state, filters: emptyFilters(filters) });

  const handleFilter = (key, value) =>
    update({ ...state, filters: { ...state.filters, [key]: value } });

  return (
    <Flex align="center" wrap="wrap" gap={3} {...rest}>
      <Box flex={{ base: "1 1 100%", md: "1 1 240px" }} maxW={{ md: "360px" }}>
        <SearchInput
          placeholder={searchPlaceholder}
          value={initialState?.search || ""}
          onSearch={handleSearch}
        />
      </Box>

      {filters.map((f) => (
        <Box key={f.key} flex={{ base: "1 1 140px", md: "0 0 auto" }}>
          <FilterSelect
            label={f.label}
            options={f.options}
            value={state.filters[f.key] ?? ""}
            onChange={(value) => handleFilter(f.key, value)}
            w="100%"
          />
        </Box>
      ))}

      <Menu placement="bottom-end">
        {/* MenuButton wraps its content in a <span>, so the icon goes inside as a child
            (an `icon` prop would be ignored and the button would look empty – see RowActionMenu). */}
        <MenuButton as={Button} variant="outline" size="sm" px={0} aria-label="Filter options">
          <Icon as={FiFilter} display="block" mx="auto" aria-hidden="true" />
        </MenuButton>
        <MenuList minW="auto" py={1} fontSize="sm" zIndex="dropdown">
          <MenuItem onClick={handleClearFilters}>Clear filters</MenuItem>
        </MenuList>
      </Menu>
    </Flex>
  );
};

export default TableToolbar;
