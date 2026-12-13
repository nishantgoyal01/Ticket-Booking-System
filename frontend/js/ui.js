// Shared, dependency-free UI helpers: escaping, formatting, button loading
// state, validation, and the procedural cover-art generator. Feature modules
// import these directly so logic lives in one place rather than being
// duplicated per file or threaded through the context object.

/* ---------- Escaping ---------- */

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function escapeClass(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9-]/g, '');
}

/* ---------- Formatting ---------- */

export function formatPrice(value) {
  const number = Number(value);
  if (Number.isNaN(number)) return String(value);
  // INR with Indian digit grouping (e.g. ₹1,20,000.00), displayed in ₹.
  return number.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
}

export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// Convert a datetime-local input value (local wall-clock) to an ISO-8601 UTC
// instant expected by the API. Pass-through if already unparseable.
export function toIsoUtc(localValue) {
  if (!localValue) return '';
  const date = new Date(localValue);
  return Number.isNaN(date.getTime()) ? localValue : date.toISOString();
}

// Convert an ISO instant from the API into a value suitable for a
// datetime-local input (YYYY-MM-DDTHH:mm in the user's local timezone).
export function toLocalInput(isoValue) {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/* ---------- Buttons ---------- */

// Toggle a button into/out of its loading state (spinner + disabled).
export function setButtonLoading(button, loading) {
  if (!button) return;
  button.classList.toggle('is-loading', loading);
  button.disabled = loading;
}

/* ---------- Validation ---------- */

// Basic email validity check (mirrors the browser's type=email heuristic).
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email));
}

// Score a password 0-4 for the strength meter. Purely advisory UX, not security.
export function passwordStrength(password) {
  let score = 0;
  if (!password) return 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4);
}

export const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

// One or two uppercase initials from an email, for the avatar bubble.
export function initialsFromEmail(email) {
  const name = String(email).split('@')[0] || '';
  const parts = name.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'U';
}

/* ---------- Categories ---------- */

// The four real categories served by the backend. Each carries the display
// label, a Bootstrap icon, a short blurb, and the three-colour mesh palette
// used by the procedural cover generator. No mock categories are introduced.
export const CATEGORIES = [
  {
    key: 'concert',
    label: 'Concerts',
    icon: 'bi-music-note-beamed',
    blurb: 'Live music & gigs',
    palette: ['#6366f1', '#a855f7', '#ec4899'],
  },
  {
    key: 'conference',
    label: 'Conferences',
    icon: 'bi-easel2-fill',
    blurb: 'Tech & business',
    palette: ['#2563eb', '#06b6d4', '#0ea5e9'],
  },
  {
    key: 'sports',
    label: 'Sports',
    icon: 'bi-trophy-fill',
    blurb: 'Matches & races',
    palette: ['#059669', '#10b981', '#84cc16'],
  },
  {
    key: 'theatre',
    label: 'Theatre',
    icon: 'bi-mask',
    blurb: 'Plays & musicals',
    palette: ['#ea580c', '#f43f5e', '#f59e0b'],
  },
];

const CATEGORY_INDEX = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));

export function categoryMeta(key) {
  return CATEGORY_INDEX[key] || {
    key,
    label: key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Event',
    icon: 'bi-stars',
    blurb: '',
    palette: ['#6366f1', '#a855f7', '#ec4899'],
  };
}

/* ---------- Procedural cover art ---------- */

// Deterministic 32-bit hash so each event gets a stable, unique-looking cover.
export function hashString(str) {
  const s = String(str);
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

// Build an SVG mesh-gradient cover for an event. The base palette comes from
// the category; the blob positions are seeded by the event id + code so every
// event looks distinct while remaining consistent across renders. No external
// images — this is pure UI chrome, not data.
export function coverSvg(event) {
  const meta = categoryMeta(event?.category);
  const [c1, c2, c3] = meta.palette;
  const seed = `${event?.id ?? ''}:${event?.event_code ?? ''}`;
  const h = hashString(seed);
  const id = `cv${h}`;
  const b1cx = 12 + (h % 50);
  const b1cy = 8 + ((h >> 3) % 45);
  const b2cx = 45 + ((h >> 7) % 45);
  const b2cy = 35 + ((h >> 11) % 45);
  return `<svg class="cover-svg" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="220">
        <stop offset="0" stop-color="${c1}"/>
        <stop offset="1" stop-color="${c3}"/>
      </linearGradient>
      <radialGradient id="${id}r1" cx="${b1cx}%" cy="${b1cy}%" r="65%">
        <stop offset="0" stop-color="${c2}" stop-opacity="0.9"/>
        <stop offset="1" stop-color="${c2}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${id}r2" cx="${b2cx}%" cy="${b2cy}%" r="60%">
        <stop offset="0" stop-color="${c3}" stop-opacity="0.7"/>
        <stop offset="1" stop-color="${c3}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="400" height="220" fill="url(#${id}g)"/>
    <rect width="400" height="220" fill="url(#${id}r1)"/>
    <rect width="400" height="220" fill="url(#${id}r2)"/>
  </svg>`;
}

/* ---------- Date helpers ---------- */

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Split an ISO datetime into structured parts for chips and details.
export function dateParts(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    day: d.getDate(),
    mon: MONTHS[d.getMonth()],
    year: d.getFullYear(),
    weekday: WEEKDAYS[d.getDay()],
    time: d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
  };
}

// A friendly full date string, e.g. "Saturday, 23 January 2027 · 19:30".
export function formatFullDateTime(iso) {
  const p = dateParts(iso);
  if (!p) return String(iso);
  const monthLong = new Date(iso).toLocaleString(undefined, { month: 'long' });
  return `${p.weekday}, ${p.day} ${monthLong} ${p.year} · ${p.time}`;
}

/* ---------- Derived event description ---------- */

// Build an honest, professional overview from the real API fields only. No
// fabricated line-up, organizer name, or facts beyond what the backend returns.
export function eventDescription(event) {
  if (!event) return '';
  const cat = categoryMeta(event.category).label.toLowerCase();
  const when = formatFullDateTime(event.event_datetime);
  const price = formatPrice(event.ticket_price);
  const seats = event.seats_available;
  const seatsPhrase = seats > 0
    ? `${seats} seat${seats === 1 ? '' : 's'} are currently available`
    : 'this event is currently sold out';
  return `${escapeHtml(event.name)} is a ${escapeHtml(cat)} event held at ${escapeHtml(event.venue)}, scheduled for ${escapeHtml(when)}. General admission starts at ${escapeHtml(price)} per ticket and ${seatsPhrase}. Every booking is confirmed instantly and your tickets appear in the My Bookings dashboard — no waiting, no email gates.`;
}

/* ---------- Featured curation ---------- */

// Honest curation: the soonest upcoming events are surfaced as "featured".
// There is no popularity/trending signal in the API, so we rank strictly by
// event date (ascending) and take the first N. Never fabricates a ranking.
export function pickFeatured(events, count = 2) {
  return [...events]
    .sort((a, b) => new Date(a.event_datetime) - new Date(b.event_datetime))
    .slice(0, count);
}
