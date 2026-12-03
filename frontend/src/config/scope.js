// Scope authorization (S2-26). Only these roles see Authorize. Role names follow the
// task; to be confirmed with the backend.
export const SCOPE_AUTHORIZER_ROLES = ["LEAD", "APPROVER"];

export const canAuthorizeScope = (user) =>
  (user?.roles || []).some((role) => SCOPE_AUTHORIZER_ROLES.includes(role));
