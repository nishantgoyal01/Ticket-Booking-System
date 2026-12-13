// App entry point. Owns the shared app-level helpers (toast, confirm dialog,
// view switching) and injects them into each feature module via a context
// object, so dependencies flow one way (app -> features) with no circular
// imports. Pure helpers (formatting, escaping) live in ui.js and are imported
// directly by the features that need them.

import { initAuth, openAuthModal, refreshAuthUi, restoreSession } from './auth.js';
import { initEvents, loadAdminEvents, loadEvents, refreshDetailsIfVisible } from './events.js';
import { initBookings, loadBookings } from './bookings.js';
import { getTheme, setTheme } from './storage.js';
import { escapeHtml } from './ui.js';

// --- Toast notifications --------------------------------------------------

const TOAST_ICONS = {
  success: 'bi-check-circle-fill',
  danger: 'bi-exclamation-triangle-fill',
  warning: 'bi-exclamation-triangle-fill',
  primary: 'bi-info-circle-fill',
  secondary: 'bi-info-circle-fill',
};

export function showToast(message, type = 'primary') {
  const container = document.getElementById('toastContainer');
  const wrapper = document.createElement('div');
  const icon = TOAST_ICONS[type] || TOAST_ICONS.primary;
  wrapper.innerHTML = `
    <div class="toast align-items-center text-bg-${type} border-0" role="alert">
      <div class="d-flex">
        <div class="toast-body"><i class="bi ${icon} me-2"></i>${escapeHtml(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    </div>`;
  const element = wrapper.firstElementChild;
  container.appendChild(element);
  const toast = new bootstrap.Toast(element, { delay: 4000 });
  toast.show();
  element.addEventListener('hidden.bs.toast', () => element.remove());
}

// --- View switching -------------------------------------------------------

export function switchView(name) {
  document.querySelectorAll('.view').forEach((view) => {
    view.hidden = view.id !== `view-${name}`;
  });
  document.querySelectorAll('.nav-link[data-view]').forEach((link) => {
    link.classList.toggle('active', link.dataset.view === name);
  });
  // Load the view's data lazily when it becomes visible.
  if (name === 'events') loadEvents();
  else if (name === 'bookings') loadBookings();
  else if (name === 'admin') loadAdminEvents();
  // Close the collapsed mobile navbar after navigating.
  const navCollapse = document.getElementById('navMenu');
  if (navCollapse.classList.contains('show')) {
    bootstrap.Collapse.getInstance(navCollapse)?.hide();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// React to login/logout by refreshing whatever view is currently shown.
function handleAuthChanged() {
  const active = document.querySelector('.view:not([hidden])');
  if (!active) return;
  if (active.id === 'view-events') loadEvents();
  else if (active.id === 'view-bookings') loadBookings();
  else if (active.id === 'view-admin') loadAdminEvents();
  else if (active.id === 'view-details') refreshDetailsIfVisible();
}

// --- Confirm dialog (Promise-based, replaces window.confirm) --------------

let confirmModal = null;
let confirmResolve = null;

function confirmDialog(title, body) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmBody').textContent = body;
  return new Promise((resolve) => {
    confirmResolve = resolve;
    confirmModal.show();
  });
}

function initConfirmDialog() {
  confirmModal = new bootstrap.Modal(document.getElementById('confirmModal'));
  document.getElementById('confirmOk').addEventListener('click', () => {
    confirmModal.hide();
    if (confirmResolve) { confirmResolve(true); confirmResolve = null; }
  });
  // Resolving false when the dialog is dismissed (Cancel button, X, backdrop).
  document.getElementById('confirmModal').addEventListener('hidden.bs.modal', () => {
    if (confirmResolve) { confirmResolve(false); confirmResolve = null; }
  });
}

// --- Theme toggle ---------------------------------------------------------

function initTheme() {
  const stored = getTheme();
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(stored || (prefersDark ? 'dark' : 'light'));
  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-bs-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-bs-theme', theme);
  setTheme(theme);
  const icon = document.querySelector('#themeToggle i');
  if (icon) icon.className = theme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f1117' : '#4f46e5');
}

// --- Bootstrap wiring -----------------------------------------------------

async function init() {
  const ctx = {
    showToast,
    confirm: confirmDialog,
    switchView,
    openAuthModal,
    onAuthChanged: handleAuthChanged,
  };

  initTheme();
  initConfirmDialog();
  initAuth(ctx);
  initEvents(ctx);
  initBookings(ctx);

  // Navbar links and brand logo both carry data-view.
  document.querySelectorAll('[data-view]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      switchView(link.dataset.view);
    });
  });

  // Footer year.
  document.getElementById('footerYear').textContent = new Date().getFullYear();

  // Validate any stored token before showing the initial view, so a stale
  // session is cleared silently and a valid one restores the admin/bookings nav.
  await restoreSession();
  refreshAuthUi();

  switchView('events');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
