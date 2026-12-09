// What a scope version changes compared with the version before it (S2-24 / S2-26).

import { getCapabilitiesInScope, getDeliverable } from "../config/methodology";
import { WORKSPACE_ROUTES } from "../config/routes";

const without = (list, other) => list.filter((item) => !other.includes(item));

const workspaceNames = (keys) =>
  WORKSPACE_ROUTES.filter((w) => keys.includes(w.key))
    .map((w) => w.label)
    .join(" + ");

/** Deliverable names added / removed: { added: [name], removed: [name] }. */
export const getScopeChanges = (deliverableIds = [], previousIds = []) => {
  const names = (ids) => ids.map((id) => getDeliverable(id)?.name || id);
  return {
    added: names(without(deliverableIds, previousIds)),
    removed: names(without(previousIds, deliverableIds)),
  };
};

/**
 * Summary line of a version, e.g. "Added Modernization Assessment | 8 deliverables".
 * The first version (no previous) lists its workspaces.
 */
export const getScopeSummary = (version, previous) => {
  const isDraft = version.status === "Draft";
  const workspaces = getCapabilitiesInScope(version.deliverableIds);
  const before = previous ? getCapabilitiesInScope(previous.deliverableIds) : [];
  const added = workspaceNames(without(workspaces, before));
  const removed = workspaceNames(without(before, workspaces));

  const changes = previous
    ? [added && `${isDraft ? "Add" : "Added"} ${added}`, removed && `${isDraft ? "Remove" : "Removed"} ${removed}`]
    : [];
  const text = changes.filter(Boolean).join(", ") || workspaceNames(workspaces);
  const count = `${version.deliverables} deliverable${version.deliverables === 1 ? "" : "s"}`;
  return `${text} | ${count}${isDraft ? " if approved" : ""}`;
};

/** "+2 deliverables; validate prerequisites; preserve all prior artifacts and history." */
export const getScopeImpact = ({ added, removed }) => {
  const parts = [added.length && `+${added.length}`, removed.length && `-${removed.length}`].filter(Boolean);
  const total = added.length + removed.length;
  const change = parts.length ? `${parts.join(" / ")} deliverable${total === 1 ? "" : "s"}` : "No deliverable changes";
  return `${change}; validate prerequisites; preserve all prior artifacts and history.`;
};
