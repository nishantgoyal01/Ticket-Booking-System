// Base URL of the backend API.
// Override before this module loads by setting window.API_BASE (useful when the
// frontend is deployed separately from the backend). Defaults to the local dev server.
export const API_BASE = window.API_BASE || 'http://127.0.0.1:8000';

// Build a fully-qualified API URL from a path. Absolute URLs pass through unchanged.
export function apiUrl(path) {
  return path.startsWith('http') ? path : `${API_BASE}${path}`;
}
