// API client (S2-18).
// One place for calls to the backend: base URL, access token, JSON and error handling.
// Services use it; pages and components never call fetch for project data themselves.
//
//   apiGet(projectPath("/dashboard"))                → GET  /api/projects/1/dashboard
//   apiPost(projectPath("/workspaces/x/run"), body)  → POST with a JSON body
//
// A failed request throws ApiError: `message` is the API's error text (or a general
// one) plus its first field error, e.g. "Invalid project – Must be an active user.";
// `status` is the HTTP status (0 = server not reachable), `details` the API's field
// errors when it sends them, `serverMessage` the error text without the field error.
//
// Settings (frontend/.env.development):
//   REACT_APP_API_BASE_URL – e.g. http://localhost:5000/api
//   REACT_APP_PROJECT_ID   – project the workspace screens show until project selection
//                            uses the projects API (default 1)
//   REACT_APP_USE_MOCKS    – "true" = the services return mock data, no backend needed

const BASE_URL = (process.env.REACT_APP_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, "");

export const USE_MOCKS = process.env.REACT_APP_USE_MOCKS === "true";

const DEFAULT_PROJECT_ID = process.env.REACT_APP_PROJECT_ID || "1";
const PROJECT_STORAGE_KEY = "currentProjectId";

export class ApiError extends Error {
  constructor(message, status, details = null, serverMessage = message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.serverMessage = serverMessage;
  }
}

// Saved by utils/auth.js login as { access_token, user }.
const getAccessToken = () => {
  try {
    return JSON.parse(localStorage.getItem("user"))?.access_token || null;
  } catch {
    return null;
  }
};

// First field error in the API's details, e.g. { leadId: ["Must be an active user."] } →
// "Must be an active user.". Only text inside a list counts – other details (such as the
// missing prerequisites of an authorize) are data, not messages.
const firstDetail = (details, isListItem = false) => {
  if (typeof details === "string") return isListItem ? details : null;
  if (Array.isArray(details)) {
    for (const value of details) {
      const text = firstDetail(value, true);
      if (text) return text;
    }
    return null;
  }
  if (details && typeof details === "object") {
    for (const value of Object.values(details)) {
      const text = firstDetail(value);
      if (text) return text;
    }
  }
  return null;
};

/** The project the workspace screens and dashboard show. */
export const getCurrentProjectId = () => localStorage.getItem(PROJECT_STORAGE_KEY) || DEFAULT_PROJECT_ID;

/** Switch project, e.g. when a project is opened from the Projects page. */
export const setCurrentProjectId = (projectId) => localStorage.setItem(PROJECT_STORAGE_KEY, String(projectId));

/** "/dashboard" → "/projects/1/dashboard" for the current project. */
export const projectPath = (path = "") => `/projects/${encodeURIComponent(getCurrentProjectId())}${path}`;

/** Full address of an API path, for calls apiRequest can't do (file upload / download). */
export const apiUrl = (path) => `${BASE_URL}${path}`;

/** { Authorization: "Bearer …" }, or {} when nobody is signed in. */
export const authHeaders = () => {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** The ApiError for a failed response; `data` is its JSON body (or null). */
export const toApiError = (status, data) => {
  // Our APIs send { error, details }; flask-jwt-extended sends { msg } (401 / 422).
  const serverMessage = data?.error || data?.msg || `Request failed (${status}).`;
  const detail = firstDetail(data?.details);
  const message = detail ? `${serverMessage} – ${detail}` : serverMessage;
  return new ApiError(message, status, data?.details || null, serverMessage);
};

/**
 * Call the API and return the JSON body.
 * @param {string} path – after the base URL, e.g. "/projects/1/dashboard"
 * @param {{ method?: string, body?: object }} [options]
 */
export const apiRequest = async (path, { method = "GET", body } = {}) => {
  const headers = { Accept: "application/json", ...authHeaders() };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Could not reach the server. Please try again.", 0);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(response.status, data);
  return data;
};

export const apiGet = (path) => apiRequest(path);

export const apiPost = (path, body = {}) => apiRequest(path, { method: "POST", body });
