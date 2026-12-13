// Authentication: login, register, logout, session restore, and the navbar
// auth area. Shared app-level helpers (toast, view switching) are injected via
// initAuth(ctx) so this module never imports app.js directly (no circular dep).
// Pure helpers (formatting, validation) come from ui.js.

import { api } from './api.js';
import {
  clearSession,
  getCurrentUser,
  getToken,
  setCurrentUser,
  setToken,
} from './storage.js';
import {
  escapeHtml,
  initialsFromEmail,
  isValidEmail,
  passwordStrength,
  setButtonLoading,
  STRENGTH_LABELS,
} from './ui.js';

let ctx = null;
let authModal = null;

export function initAuth(sharedCtx) {
  ctx = sharedCtx;
  authModal = new bootstrap.Modal(document.getElementById('authModal'));

  // Tab switching inside the auth modal.
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.addEventListener('click', () => switchAuthTab(tab.dataset.authTab));
  });

  // Password visibility toggles (work for whichever form is visible).
  document.querySelectorAll('.pw-toggle').forEach((btn) => {
    btn.addEventListener('click', () => togglePassword(btn));
  });

  // Live password strength meter on the register form.
  const registerPassword = document.getElementById('registerPassword');
  registerPassword.addEventListener('input', () => updateStrength(registerPassword.value));

  // Inline validation: clear the invalid state as the user types.
  ['loginEmail', 'loginPassword', 'registerEmail', 'registerPassword'].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener('input', () => el.classList.remove('is-invalid'));
  });

  document.getElementById('loginForm').addEventListener('submit', onLoginSubmit);
  document.getElementById('registerForm').addEventListener('submit', onRegisterSubmit);

  // Logout + open-auth buttons are rendered dynamically into #authArea.
  document.getElementById('authArea').addEventListener('click', (event) => {
    if (event.target.closest('[data-action="logout"]')) onLogout();
    else if (event.target.closest('[data-action="open-login"]')) openAuthModal('login');
    else if (event.target.closest('[data-action="open-register"]')) openAuthModal('register');
  });

  renderAuthArea();
}

export function openAuthModal(mode = 'login') {
  switchAuthTab(mode);
  // Clear any leftover values/errors from a previous attempt.
  document.getElementById('loginForm').reset();
  document.getElementById('registerForm').reset();
  document.querySelectorAll('#authModal .is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  updateStrength('');
  authModal.show();
  // Focus the first field of the active form once the modal transition starts.
  setTimeout(() => {
    document.getElementById(mode === 'register' ? 'registerEmail' : 'loginEmail').focus();
  }, 150);
}

function switchAuthTab(mode) {
  document.querySelectorAll('[data-auth-tab]').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.authTab === mode);
  });
  document.getElementById('loginForm').hidden = mode !== 'login';
  document.getElementById('registerForm').hidden = mode !== 'register';
  const title = document.getElementById('authModalTitle');
  const subtitle = document.getElementById('authModalSubtitle');
  if (mode === 'register') {
    title.textContent = 'Create your account';
    subtitle.textContent = 'Sign up to start booking events in seconds.';
  } else {
    title.textContent = 'Welcome back';
    subtitle.textContent = 'Log in to book tickets and manage your bookings.';
  }
}

function togglePassword(btn) {
  const input = btn.parentElement.querySelector('input');
  const icon = btn.querySelector('i');
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  icon.className = showing ? 'bi bi-eye' : 'bi bi-eye-slash';
  btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
}

function updateStrength(password) {
  const bar = document.getElementById('strengthBar');
  const label = document.getElementById('strengthLabel');
  const score = passwordStrength(password);
  bar.className = 'strength-bar' + (score ? ` s-${score}` : '');
  label.textContent = password ? `Strength: ${STRENGTH_LABELS[score]}` : 'Enter a password to see its strength.';
}

async function onLoginSubmit(event) {
  event.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const emailEl = document.getElementById('loginEmail');
  const passwordEl = document.getElementById('loginPassword');

  if (!isValidEmail(email)) { emailEl.classList.add('is-invalid'); emailEl.focus(); return; }
  if (password.length < 8) { passwordEl.classList.add('is-invalid'); passwordEl.focus(); return; }

  const submitBtn = document.getElementById('loginSubmit');
  setButtonLoading(submitBtn, true);
  try {
    const data = await api.post('/api/auth/login', { email, password });
    persistSession(data);
    ctx.showToast(`Welcome back, ${data.email.split('@')[0]}!`, 'success');
    authModal.hide();
    onAuthChanged();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  } finally {
    setButtonLoading(submitBtn, false);
  }
}

async function onRegisterSubmit(event) {
  event.preventDefault();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const emailEl = document.getElementById('registerEmail');
  const passwordEl = document.getElementById('registerPassword');

  if (!isValidEmail(email)) { emailEl.classList.add('is-invalid'); emailEl.focus(); return; }
  if (password.length < 8) { passwordEl.classList.add('is-invalid'); passwordEl.focus(); return; }

  const submitBtn = document.getElementById('registerSubmit');
  setButtonLoading(submitBtn, true);
  try {
    await api.post('/api/auth/register', { email, password });
    // Auto-login so the user gets a token immediately after registering.
    const data = await api.post('/api/auth/login', { email, password });
    persistSession(data);
    ctx.showToast('Account created — you are logged in.', 'success');
    authModal.hide();
    onAuthChanged();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  } finally {
    setButtonLoading(submitBtn, false);
  }
}

function onLogout() {
  clearSession();
  ctx.showToast('You have been logged out.', 'secondary');
  onAuthChanged();
  ctx.switchView('events');
}

function persistSession(tokenData) {
  setToken(tokenData.access_token);
  setCurrentUser({ email: tokenData.email, role: tokenData.role });
}

// Validate a stored token on page load by hitting /api/auth/me. If the token is
// still valid, refresh the cached user (so a role change server-side is picked
// up); if it is rejected, clear the stale session silently.
export async function restoreSession() {
  if (!getToken()) return null;
  try {
    const me = await api.get('/api/auth/me');
    const user = { email: me.email, role: me.role };
    setCurrentUser(user);
    return user;
  } catch {
    clearSession();
    return null;
  }
}

function onAuthChanged() {
  renderAuthArea();
  const user = getCurrentUser();
  document.getElementById('navBookings').hidden = !user;
  document.getElementById('navAdmin').hidden = !(user && user.role === 'admin');
  if (ctx.onAuthChanged) ctx.onAuthChanged();
}

// Public hook so app.js can refresh the nav/auth UI after an async session
// restore (e.g. on page load after validating a stored token via /auth/me).
export function refreshAuthUi() {
  onAuthChanged();
}

export function renderAuthArea() {
  const area = document.getElementById('authArea');
  const user = getCurrentUser();
  if (user) {
    const adminBadge = user.role === 'admin'
      ? '<span class="badge text-bg-warning ms-1">admin</span>'
      : '';
    area.innerHTML = `
      <span class="user-chip" title="${escapeHtml(user.email)}">
        <span class="avatar">${escapeHtml(initialsFromEmail(user.email))}</span>
        <span class="d-none d-sm-inline">${escapeHtml(user.email)}${adminBadge}</span>
      </span>
      <button class="btn btn-sm btn-outline-danger" data-action="logout" title="Log out">
        <i class="bi bi-box-arrow-right"></i><span class="d-none d-md-inline ms-1">Logout</span>
      </button>`;
  } else {
    area.innerHTML = `
      <button class="btn btn-sm btn-outline-primary" data-action="open-login">Login</button>
      <button class="btn btn-sm btn-primary" data-action="open-register">Register</button>`;
  }
}
