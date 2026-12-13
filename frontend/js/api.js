// Thin fetch wrapper: JSON in/out, attaches the bearer token, applies a request
// timeout, and turns every non-2xx response into a thrown Error with a readable
// message. A 401 clears the local session so the UI returns to logged-out state.

import { API_BASE } from './config.js';
import { clearSession, getToken } from './storage.js';

const DEFAULT_TIMEOUT_MS = 20000;

export async function apiRequest(method, path, { body, auth = true, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const init = { method, headers };
  if (body !== undefined && body !== null) {
    init.body = JSON.stringify(body);
  }

  // Abort after timeoutMs so a hung backend cannot freeze the UI forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  init.signal = controller.signal;

  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The request timed out. Please check your connection and try again.');
    }
    throw new Error('Network error: unable to reach the server.');
  } finally {
    clearTimeout(timer);
  }

  // A 401 means our token is no longer valid; drop local auth state.
  if (response.status === 401) {
    clearSession();
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!response.ok) {
    const error = new Error(parseErrorDetail(data, response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}

function parseErrorDetail(data, status) {
  if (!data) {
    return status === 401 ? 'You are not authorized. Please log in again.' : 'Request failed.';
  }
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) {
    // Pydantic validation errors arrive as [{ msg, loc, ... }, ...].
    return data.detail.map((entry) => entry.msg || JSON.stringify(entry)).join('; ');
  }
  if (typeof data.message === 'string') return data.message;
  if (typeof data === 'string') return data;
  return 'Request failed.';
}

// Convenience verbs used across the app.
export const api = {
  get: (path, opts) => apiRequest('GET', path, opts),
  post: (path, body, opts) => apiRequest('POST', path, { ...opts, body }),
  put: (path, body, opts) => apiRequest('PUT', path, { ...opts, body }),
  del: (path, opts) => apiRequest('DELETE', path, opts),
};
