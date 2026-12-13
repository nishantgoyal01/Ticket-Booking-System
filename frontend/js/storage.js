// Token, current-user and theme persistence in localStorage.
// Kept tiny and centralized so auth/theme state is read/written in one place.

const TOKEN_KEY = 'eventtix.token';
const USER_KEY = 'eventtix.user';
const THEME_KEY = 'eventtix.theme';

/* ----- Auth session ----- */
export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || null;
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function getCurrentUser() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setCurrentUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearCurrentUser() {
  localStorage.removeItem(USER_KEY);
}

export function isLoggedIn() {
  return !!getToken();
}

export function clearSession() {
  clearToken();
  clearCurrentUser();
}

/* ----- Theme preference ----- */
export function getTheme() {
  return localStorage.getItem(THEME_KEY) || null;
}

export function setTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}
