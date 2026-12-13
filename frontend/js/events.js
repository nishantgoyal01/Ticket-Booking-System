// Events: public listing + search, featured/trending discovery, category
// browse, the event-details page, the booking flow, and admin event controls.
// Shared app-level helpers (toast, view switching, confirm dialog) arrive via
// initEvents(ctx); pure helpers (formatting, escaping, cover art) come from ui.js.
//
// All API contracts are preserved exactly:
//   GET /api/events, GET /api/events/search, POST /api/events,
//   PUT /api/events/{id}, DELETE /api/events/{id},
//   POST /api/events/{id}/add-seats, POST /api/events/{id}/book.

import { api } from './api.js';
import { getCurrentUser } from './storage.js';
import {
  CATEGORIES,
  categoryMeta,
  coverSvg,
  dateParts,
  escapeClass,
  escapeHtml,
  eventDescription,
  formatDateTime,
  formatFullDateTime,
  formatPrice,
  pickFeatured,
  setButtonLoading,
  toIsoUtc,
  toLocalInput,
} from './ui.js';

let ctx = null;
let bookModal = null;
let seatsModal = null;
let bookModalEvent = null;
let seatsModalEvent = null;
let currentDetailsEvent = null;

export function initEvents(sharedCtx) {
  ctx = sharedCtx;
  bookModal = new bootstrap.Modal(document.getElementById('bookModal'));
  seatsModal = new bootstrap.Modal(document.getElementById('seatsModal'));

  // Discovery: hero search, category chips, explore CTA, featured "view all".
  document.getElementById('heroSearchForm').addEventListener('submit', onHeroSearchSubmit);
  document.getElementById('heroChips').addEventListener('click', onCategoryChipClick);
  document.getElementById('catTiles').addEventListener('click', onCategoryChipClick);
  document.querySelector('[data-action="explore"]').addEventListener('click', scrollToEvents);
  document.getElementById('featuredViewAll').addEventListener('click', onFeaturedViewAll);

  // Search / filter form.
  document.getElementById('searchForm').addEventListener('submit', onSearchSubmit);
  document.getElementById('searchReset').addEventListener('click', onSearchReset);
  document.getElementById('emptyReset').addEventListener('click', onSearchReset);

  // Admin event form.
  document.getElementById('eventForm').addEventListener('submit', onEventFormSubmit);
  document.getElementById('eventFormCancel').addEventListener('click', resetEventForm);

  // Booking modal: stepper + live total + success actions.
  document.getElementById('bookForm').addEventListener('submit', onBookSubmit);
  document.getElementById('bookMinus').addEventListener('click', () => stepTickets(-1));
  document.getElementById('bookPlus').addEventListener('click', () => stepTickets(1));
  document.getElementById('bookTickets').addEventListener('input', updateBookTotal);
  document.getElementById('successBookings').addEventListener('click', () => {
    bookModal.hide();
    ctx.switchView('bookings');
  });
  // Reset the booking modal to its form state whenever it is closed, so the
  // success screen never lingers into the next booking attempt.
  document.getElementById('bookModal').addEventListener('hidden.bs.modal', resetBookModalState);

  // Add-seats modal.
  document.getElementById('seatsForm').addEventListener('submit', onSeatsSubmit);

  // Delegated clicks/keys for dynamically rendered grids + details content.
  document.getElementById('eventsGrid').addEventListener('click', onGridClick);
  document.getElementById('eventsGrid').addEventListener('keydown', onGridKeydown);
  document.getElementById('featuredRow').addEventListener('click', onGridClick);
  document.getElementById('featuredRow').addEventListener('keydown', onGridKeydown);
  document.getElementById('detailsContent').addEventListener('click', onDetailsContentClick);

  // Admin row actions.
  document.getElementById('adminBody').addEventListener('click', onAdminRowClick);

  // Discovery chrome that doesn't depend on fetched data: render once on init.
  renderHeroChips();
}

// --- Discovery: hero + categories + featured ------------------------------

function renderHeroChips() {
  const chips = CATEGORIES.map(
    (c) => `<button type="button" class="chip" data-cat="${c.key}"><i class="bi ${c.icon}"></i>${escapeHtml(c.label)}</button>`,
  ).join('');
  document.getElementById('heroChips').innerHTML = chips;
}

function renderCategoryTiles(events) {
  const counts = {};
  for (const e of events) counts[e.category] = (counts[e.category] || 0) + 1;
  document.getElementById('catTiles').innerHTML = CATEGORIES.map((c) => {
    const count = counts[c.key] || 0;
    return `<button type="button" class="cat-tile" data-cat="${c.key}" style="--cat-c1:${c.palette[0]};--cat-c2:${c.palette[1]}">
      <span class="cat-icon"><i class="bi ${c.icon}"></i></span>
      <span class="cat-label">${escapeHtml(c.label)}</span>
      <span class="cat-blurb">${escapeHtml(c.blurb)}</span>
      <span class="cat-count">${count} event${count === 1 ? '' : 's'}</span>
    </button>`;
  }).join('');
}

function renderFeatured(events) {
  const row = document.getElementById('featuredRow');
  const featured = pickFeatured(events, 2);
  row.innerHTML = featured.length ? featured.map(featuredCardHtml).join('') : '';
}

function setHeroCount(n) {
  const el = document.getElementById('heroEventCount');
  if (el) el.textContent = n;
}

function onHeroSearchSubmit(event) {
  event.preventDefault();
  const q = document.getElementById('heroSearch').value.trim();
  document.getElementById('f-name').value = q;
  loadEvents(buildQuery(new FormData(document.getElementById('searchForm'))));
  scrollToEvents();
}

function onCategoryChipClick(event) {
  const target = event.target.closest('[data-cat]');
  if (!target) return;
  applyCategoryFilter(target.dataset.cat);
}

function applyCategoryFilter(cat) {
  document.getElementById('f-category').value = cat;
  loadEvents(buildQuery(new FormData(document.getElementById('searchForm'))));
  document.querySelectorAll('#heroChips .chip').forEach((c) => {
    c.classList.toggle('active', c.dataset.cat === cat);
  });
  scrollToEvents();
}

function onFeaturedViewAll() {
  document.getElementById('searchForm').reset();
  document.querySelectorAll('#heroChips .chip').forEach((c) => c.classList.remove('active'));
  loadEvents();
  scrollToEvents();
}

function scrollToEvents() {
  document.getElementById('eventsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- Public listing + search ----------------------------------------------

export async function loadEvents(queryParams = null) {
  const path = queryParams ? `/api/events/search?${queryParams}` : '/api/events';
  showEventsLoading(true);
  try {
    const events = await api.get(path);
    renderEvents(events);
    // The discovery rails (featured, categories, hero count) reflect the full
    // upcoming catalogue, so they refresh only on an unfiltered load.
    if (!queryParams) {
      renderFeatured(events);
      renderCategoryTiles(events);
      setHeroCount(events.length);
    }
  } catch (error) {
    ctx.showToast(error.message, 'danger');
    renderEvents([]);
  } finally {
    showEventsLoading(false);
  }
}

function showEventsLoading(loading) {
  document.getElementById('eventsLoading').hidden = !loading;
  if (loading) {
    document.getElementById('eventsGrid').innerHTML = '';
    document.getElementById('eventsEmpty').hidden = true;
  }
}

function onSearchSubmit(event) {
  event.preventDefault();
  loadEvents(buildQuery(new FormData(event.target)));
}

function onSearchReset() {
  document.getElementById('searchForm').reset();
  document.querySelectorAll('#heroChips .chip').forEach((c) => c.classList.remove('active'));
  loadEvents();
}

function buildQuery(formData) {
  const params = new URLSearchParams();
  for (const [key, value] of formData.entries()) {
    if (!value) continue;
    if (key === 'date_from' || key === 'date_to') {
      const iso = toIsoUtc(value);
      if (iso) params.set(key, iso);
    } else {
      params.set(key, value);
    }
  }
  return params.toString();
}

function renderEvents(events) {
  const grid = document.getElementById('eventsGrid');
  const empty = document.getElementById('eventsEmpty');
  const count = document.getElementById('eventsCount');
  grid.innerHTML = '';
  if (!events.length) {
    empty.hidden = false;
    count.textContent = '';
    return;
  }
  empty.hidden = true;
  count.textContent = `${events.length} event${events.length > 1 ? 's' : ''} found`;
  grid.innerHTML = events.map(eventCardHtml).join('');
}

// --- Card markup -----------------------------------------------------------

function bookControlFor(event) {
  const seats = event.seats_available;
  const user = getCurrentUser();
  const isPast = new Date(event.event_datetime) <= new Date();
  const soldOut = seats === 0 || isPast;
  if (!user) {
    return `<button class="btn btn-outline-primary btn-sm w-100" data-action="login-to-book"><i class="bi bi-box-arrow-in-right me-1"></i>Login to book</button>`;
  }
  if (soldOut) {
    return `<button class="btn btn-outline-secondary btn-sm w-100" disabled>${isPast ? '<i class="bi bi-clock me-1"></i>Event started' : '<i class="bi bi-x-circle me-1"></i>Sold out'}</button>`;
  }
  return `<button class="btn btn-primary btn-sm w-100" data-action="book" data-event-id="${event.id}"><i class="bi bi-ticket-perforated me-1"></i>Book now</button>`;
}

function coverMarkup(event) {
  const meta = categoryMeta(event.category);
  const dp = dateParts(event.event_datetime);
  const dateChip = dp
    ? `<div class="cover-date"><span class="cd-day">${dp.day}</span><span class="cd-mon">${dp.mon}</span></div>`
    : '';
  return `${coverSvg(event)}<div class="cover-scrim"></div><i class="bi ${meta.icon} cover-glyph"></i>${dateChip}`;
}

function eventCardHtml(event) {
  const seats = event.seats_available;
  const seatsClass = seats === 0 ? 'none' : seats <= 5 ? 'low' : '';
  const meta = categoryMeta(event.category);
  return `
    <article class="event-card" data-action="details" data-event-id="${event.id}" role="button" tabindex="0" aria-label="View details for ${escapeHtml(event.name)}">
      <div class="event-cover cat-${escapeClass(event.category)}">
        ${coverMarkup(event)}
        <span class="cover-cat">${escapeHtml(meta.label)}</span>
      </div>
      <div class="event-card-body">
        <h3 class="event-name">${escapeHtml(event.name)}</h3>
        <div class="event-meta">
          <span><i class="bi bi-geo-alt-fill"></i>${escapeHtml(event.venue)}</span>
          <span><i class="bi bi-clock"></i>${formatDateTime(event.event_datetime)}</span>
        </div>
        <div class="event-card-foot">
          <div class="price-wrap"><span class="price-from">From</span><span class="price">${formatPrice(event.ticket_price)}</span></div>
          <span class="seats-pill ${seatsClass}">${seats} seat${seats === 1 ? '' : 's'} left</span>
        </div>
        <div class="event-card-cta">${bookControlFor(event)}</div>
      </div>
    </article>`;
}

function featuredCardHtml(event) {
  const seats = event.seats_available;
  const user = getCurrentUser();
  const isPast = new Date(event.event_datetime) <= new Date();
  const soldOut = seats === 0 || isPast;
  let cta;
  if (!user) {
    cta = `<button class="btn btn-outline-primary btn-sm" data-action="login-to-book"><i class="bi bi-box-arrow-in-right me-1"></i>Login</button>`;
  } else if (soldOut) {
    cta = `<button class="btn btn-outline-secondary btn-sm" disabled>${isPast ? 'Started' : 'Sold out'}</button>`;
  } else {
    cta = `<button class="btn btn-primary btn-sm" data-action="book" data-event-id="${event.id}"><i class="bi bi-ticket-perforated me-1"></i>Book now</button>`;
  }
  return `
    <article class="featured-card" data-action="details" data-event-id="${event.id}" role="button" tabindex="0" aria-label="View details for ${escapeHtml(event.name)}">
      <div class="event-cover featured-cover cat-${escapeClass(event.category)}">
        ${coverMarkup(event)}
      </div>
      <div class="featured-body">
        <span class="featured-tag"><i class="bi bi-stars"></i> Featured</span>
        <h3 class="event-name">${escapeHtml(event.name)}</h3>
        <div class="event-meta">
          <span><i class="bi bi-geo-alt-fill"></i>${escapeHtml(event.venue)}</span>
          <span><i class="bi bi-clock"></i>${formatDateTime(event.event_datetime)}</span>
        </div>
        <div class="featured-foot">
          <div class="price-wrap"><span class="price-from">From</span><span class="price">${formatPrice(event.ticket_price)}</span></div>
          ${cta}
        </div>
      </div>
    </article>`;
}

function onGridClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  handleCardAction(target);
}

// Keyboard activation for the card itself (role="button"). Inner <button>s
// keep their native keyboard behaviour, so we only act when the article is
// the focused element.
function onGridKeydown(event) {
  const article = event.target.closest('article[data-action="details"]');
  if (!article || event.target !== article) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    openEventDetails(Number(article.dataset.eventId));
  }
}

function handleCardAction(target) {
  const action = target.dataset.action;
  if (action === 'login-to-book') ctx.openAuthModal('login');
  else if (action === 'book') openBookModal(Number(target.dataset.eventId));
  else if (action === 'details') openEventDetails(Number(target.dataset.eventId));
}

// --- Event details view ----------------------------------------------------

export async function openEventDetails(eventId) {
  const content = document.getElementById('detailsContent');
  content.innerHTML = `<div class="skeleton" style="height:420px;border-radius:var(--et-radius)"></div>`;
  ctx.switchView('details');
  try {
    const events = await api.get('/api/events');
    const event = events.find((e) => e.id === eventId);
    if (!event) {
      currentDetailsEvent = null;
      content.innerHTML = detailsNotFoundHtml();
      return;
    }
    currentDetailsEvent = event;
    content.innerHTML = detailsHtml(event);
  } catch (error) {
    ctx.showToast(error.message, 'danger');
    content.innerHTML = detailsErrorHtml(error.message);
  }
}

// Refresh the details view if it is currently visible (e.g. after login/logout
// so the book CTA reflects the new auth state). Called from app.js.
export function refreshDetailsIfVisible() {
  if (document.getElementById('view-details').hidden) return;
  if (!currentDetailsEvent) return;
  openEventDetails(currentDetailsEvent.id);
}

function onDetailsContentClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'book') openBookModal(Number(target.dataset.eventId));
  else if (action === 'login-to-book') ctx.openAuthModal('login');
  else if (action === 'back-to-events') ctx.switchView('events');
}

function detailsHtml(event) {
  const meta = categoryMeta(event.category);
  const seats = event.seats_available;
  const user = getCurrentUser();
  const isPast = new Date(event.event_datetime) <= new Date();
  const soldOut = seats === 0 || isPast;
  const dp = dateParts(event.event_datetime);
  const dateChip = dp
    ? `<div class="cover-date"><span class="cd-day">${dp.day}</span><span class="cd-mon">${dp.mon}</span></div>`
    : '';

  let bookAside;
  if (!user) {
    bookAside = `
      <div class="book-card">
        <div class="bc-price"><span class="bc-amount">${formatPrice(event.ticket_price)}</span><span class="bc-per">/ ticket</span></div>
        <div class="bc-avail"><i class="bi bi-people-fill"></i> ${seats} seat${seats === 1 ? '' : 's'} available</div>
        <button class="btn btn-primary btn-lg" data-action="login-to-book"><i class="bi bi-box-arrow-in-right me-1"></i>Login to book</button>
        <p class="bc-note">Log in to reserve your seats.</p>
      </div>`;
  } else if (soldOut) {
    bookAside = `
      <div class="book-card">
        <div class="bc-price"><span class="bc-amount">${formatPrice(event.ticket_price)}</span><span class="bc-per">/ ticket</span></div>
        <div class="details-soldout-banner"><i class="bi bi-${isPast ? 'clock' : 'x-circle'}"></i> ${isPast ? 'This event has already started.' : 'Sold out — no seats left.'}</div>
      </div>`;
  } else {
    bookAside = `
      <div class="book-card">
        <div class="bc-price"><span class="bc-amount">${formatPrice(event.ticket_price)}</span><span class="bc-per">/ ticket</span></div>
        <div class="bc-avail"><i class="bi bi-people-fill"></i> ${seats} seat${seats === 1 ? '' : 's'} available</div>
        <button class="btn btn-primary btn-lg" data-action="book" data-event-id="${event.id}"><i class="bi bi-ticket-perforated me-1"></i>Book now</button>
        <p class="bc-note">Instant confirmation · free cancellation until event start.</p>
      </div>`;
  }

  return `
    <div class="details-hero">
      <div class="event-cover cat-${escapeClass(event.category)}">
        ${coverSvg(event)}
        <div class="cover-scrim"></div>
        <i class="bi ${meta.icon} cover-glyph"></i>
        ${dateChip}
        <span class="cover-cat">${escapeHtml(meta.label)}</span>
      </div>
    </div>
    <div class="details-grid">
      <div class="details-main">
        <div class="details-title-block">
          <span class="cover-cat">${escapeHtml(meta.label)}</span>
          <h1 class="details-title">${escapeHtml(event.name)}</h1>
          <div class="details-meta-row">
            <span class="dm-item"><i class="bi bi-clock"></i>${escapeHtml(formatFullDateTime(event.event_datetime))}</span>
            <span class="dm-item"><i class="bi bi-geo-alt-fill"></i>${escapeHtml(event.venue)}</span>
            <span class="dm-item"><i class="bi bi-ticket-perforated"></i>${seats} seat${seats === 1 ? '' : 's'} left</span>
          </div>
        </div>
        <div class="details-card">
          <h3><i class="bi bi-info-circle-fill"></i>About this event</h3>
          <p>${eventDescription(event)}</p>
          <div class="organizer-chip">
            <span class="oc-mark"><i class="bi bi-ticket-perforated-fill"></i></span>
            <div>
              <div class="oc-name">EventTix · Verified listing</div>
              <div class="oc-sub"><i class="bi bi-patch-check-fill"></i> Listed on the EventTix platform</div>
            </div>
          </div>
        </div>
        <div class="details-card">
          <h3><i class="bi bi-ticket-perforated"></i>Ticket type</h3>
          <div class="ticket-type">
            <div>
              <div class="tt-name">General Admission</div>
              <div class="tt-sub">Standard entry · ${seats} seat${seats === 1 ? '' : 's'} currently available</div>
            </div>
            <div class="tt-price">${formatPrice(event.ticket_price)}</div>
          </div>
        </div>
        <div class="details-card">
          <h3><i class="bi bi-shield-check"></i>Good to know</h3>
          <div class="policies">
            <div class="policy-item"><span class="pi-icon"><i class="bi bi-lightning-charge-fill"></i></span><div><div class="pi-title">Instant confirmation</div><div class="pi-text">Your booking appears in My Bookings the moment you confirm.</div></div></div>
            <div class="policy-item"><span class="pi-icon"><i class="bi bi-x-circle"></i></span><div><div class="pi-title">Free cancellation</div><div class="pi-text">Cancel any time before the event starts; seats return to the pool.</div></div></div>
            <div class="policy-item"><span class="pi-icon"><i class="bi bi-ticket-perforated"></i></span><div><div class="pi-title">E-tickets</div><div class="pi-text">Your booking details serve as your ticket — no physical delivery.</div></div></div>
            <div class="policy-item"><span class="pi-icon"><i class="bi bi-hourglass-split"></i></span><div><div class="pi-title">Live availability</div><div class="pi-text">Seat counts update in real time as bookings happen.</div></div></div>
          </div>
        </div>
      </div>
      <aside class="details-aside">
        ${bookAside}
      </aside>
    </div>`;
}

function detailsNotFoundHtml() {
  return `<div class="empty-state text-center">
    <i class="bi bi-calendar-x fs-1 d-block mb-2 text-muted"></i>
    <p class="fw-bold mb-1">Event not found</p>
    <p class="text-muted small mb-3">This event may have ended or been removed.</p>
    <button class="btn btn-primary btn-sm" data-action="back-to-events"><i class="bi bi-grid-1x2 me-1"></i>Browse events</button>
  </div>`;
}

function detailsErrorHtml(message) {
  return `<div class="empty-state text-center">
    <i class="bi bi-exclamation-triangle-fill fs-1 d-block mb-2 text-muted"></i>
    <p class="fw-bold mb-1">Couldn't load this event</p>
    <p class="text-muted small mb-3">${escapeHtml(message)}</p>
    <button class="btn btn-outline-primary btn-sm" data-action="back-to-events"><i class="bi bi-arrow-left me-1"></i>Back to events</button>
  </div>`;
}

// --- Booking flow ---------------------------------------------------------

async function openBookModal(eventId) {
  try {
    // Fetch fresh event data so remaining seats are current at booking time.
    const events = await api.get('/api/events/search');
    const event = events.find((e) => e.id === eventId);
    if (!event) {
      ctx.showToast('This event is no longer available.', 'danger');
      return;
    }
    bookModalEvent = event;
    // Always start from the form view (the success screen may be left over).
    document.getElementById('bookFormWrap').hidden = false;
    document.getElementById('bookSuccess').hidden = true;
    document.getElementById('bookModalTitle').textContent = event.name;
    document.getElementById('bookModalMeta').innerHTML =
      `<span class="es-item"><i class="bi bi-geo-alt-fill"></i> ${escapeHtml(event.venue)}</span>` +
      `<span class="es-item"><i class="bi bi-clock"></i> ${formatDateTime(event.event_datetime)}</span>` +
      `<span class="es-item"><strong>${formatPrice(event.ticket_price)}</strong> each</span>`;
    const ticketsInput = document.getElementById('bookTickets');
    ticketsInput.value = 1;
    ticketsInput.max = event.seats_available;
    document.getElementById('bookModalSeats').textContent =
      `${event.seats_available} seat${event.seats_available === 1 ? '' : 's'} available`;
    updateBookTotal();
    bookModal.show();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}

function stepTickets(delta) {
  if (!bookModalEvent) return;
  const input = document.getElementById('bookTickets');
  const max = bookModalEvent.seats_available;
  let next = Math.floor(Number(input.value || 1)) + delta;
  next = Math.min(max, Math.max(1, next));
  input.value = next;
  updateBookTotal();
}

function updateBookTotal() {
  if (!bookModalEvent) return;
  const tickets = Math.max(1, Math.floor(Number(document.getElementById('bookTickets').value) || 0));
  const price = Number(bookModalEvent.ticket_price);
  const subtotal = tickets * price;
  document.getElementById('pb-tickets-label').textContent =
    `${tickets} ticket${tickets === 1 ? '' : 's'} × ${formatPrice(price)}`;
  document.getElementById('pb-subtotal').textContent = formatPrice(subtotal);
  document.getElementById('bookModalTotal').textContent = formatPrice(subtotal);
}

async function onBookSubmit(event) {
  event.preventDefault();
  if (!bookModalEvent) return;
  const tickets = Math.floor(Number(document.getElementById('bookTickets').value));
  if (!Number.isFinite(tickets) || tickets < 1) {
    ctx.showToast('Enter a valid number of tickets.', 'danger');
    return;
  }
  const submitBtn = document.getElementById('bookSubmit');
  setButtonLoading(submitBtn, true);
  try {
    const booking = await api.post(`/api/events/${bookModalEvent.id}/book`, { tickets });
    showBookingSuccess(booking, tickets);
    // Refresh the underlying view so seat counts stay live.
    loadEvents();
    if (!document.getElementById('view-details').hidden) refreshDetailsIfVisible();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  } finally {
    setButtonLoading(submitBtn, false);
  }
}

function showBookingSuccess(booking, tickets) {
  const ev = booking.event || bookModalEvent || {};
  document.getElementById('bookFormWrap').hidden = true;
  document.getElementById('bookSuccess').hidden = false;
  document.getElementById('bookModalTitle').textContent = 'Booking confirmed';
  document.getElementById('successSub').textContent =
    `You're going to ${ev.name || 'this event'}. Find your tickets anytime in My Bookings.`;
  const rows = [
    ['Event', ev.name || '—'],
    ['Date', ev.event_datetime ? formatFullDateTime(ev.event_datetime) : '—'],
    ['Venue', ev.venue || '—'],
    ['Tickets', String(tickets)],
    ['Total', formatPrice(booking.total_price)],
    ['Booking ID', `#${booking.id}`],
  ];
  document.getElementById('successDetails').innerHTML = rows
    .map(([k, v]) => `<div class="sd-row"><span>${escapeHtml(k)}</span><span>${escapeHtml(v)}</span></div>`)
    .join('');
}

function resetBookModalState() {
  document.getElementById('bookFormWrap').hidden = false;
  document.getElementById('bookSuccess').hidden = true;
  document.getElementById('bookModalTitle').textContent = 'Book tickets';
  document.getElementById('bookTickets').value = 1;
}

// --- Admin: stats + event form + management table -------------------------

export async function loadAdminEvents() {
  try {
    const events = await api.get('/api/events');
    renderAdminStats(events);
    renderAdminTable(events);
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}

function renderAdminStats(events) {
  const totalSeats = events.reduce((sum, e) => sum + (e.seats_available || 0), 0);
  const avgPrice = events.length
    ? events.reduce((sum, e) => sum + Number(e.ticket_price), 0) / events.length
    : 0;
  const categories = new Set(events.map((e) => e.category)).size;
  const stats = [
    { label: 'Events', value: events.length, icon: 'bi-calendar2-event-fill', cls: '' },
    { label: 'Seats left', value: totalSeats.toLocaleString(), icon: 'bi-people-fill', cls: 'cat-1' },
    { label: 'Avg price', value: formatPrice(avgPrice), icon: 'bi-currency-rupee', cls: 'cat-2' },
    { label: 'Categories', value: categories, icon: 'bi-tags-fill', cls: 'cat-3' },
  ];
  document.getElementById('adminStats').innerHTML = stats.map((s) => `
    <div class="col-6 col-lg-3">
      <div class="stat-card">
        <span class="stat-icon ${s.cls}"><i class="bi ${s.icon}"></i></span>
        <div>
          <div class="stat-value">${escapeHtml(String(s.value))}</div>
          <div class="stat-label">${escapeHtml(s.label)}</div>
        </div>
      </div>
    </div>`).join('');
}

function renderAdminTable(events) {
  const body = document.getElementById('adminBody');
  const empty = document.getElementById('adminEmpty');
  if (!events.length) {
    body.innerHTML = '';
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  body.innerHTML = events.map((event) => {
    const seats = event.seats_available;
    const seatsClass = seats === 0 ? 'none' : seats <= 5 ? 'low' : '';
    return `
    <tr>
      <td><code>${escapeHtml(event.event_code)}</code></td>
      <td>${escapeHtml(event.name)}</td>
      <td class="small text-muted">${formatDateTime(event.event_datetime)}</td>
      <td>${formatPrice(event.ticket_price)}</td>
      <td class="text-center"><span class="seats-pill ${seatsClass}">${seats}</span></td>
      <td class="text-end text-nowrap">
        <button class="btn btn-sm btn-outline-secondary" data-action="edit" data-event-id="${event.id}" title="Edit" aria-label="Edit"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-outline-primary" data-action="add-seats" data-event-id="${event.id}" title="Add seats" aria-label="Add seats"><i class="bi bi-plus-lg"></i></button>
        <button class="btn btn-sm btn-outline-danger" data-action="delete" data-event-id="${event.id}" title="Delete" aria-label="Delete"><i class="bi bi-trash"></i></button>
      </td>
    </tr>`;
  }).join('');
}

async function onAdminRowClick(event) {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const eventId = Number(target.dataset.eventId);
  if (target.dataset.action === 'edit') await startEdit(eventId);
  else if (target.dataset.action === 'add-seats') openSeatsModal(eventId);
  else if (target.dataset.action === 'delete') deleteEvent(eventId);
}

async function onEventFormSubmit(event) {
  event.preventDefault();
  const id = document.getElementById('ef-id').value;
  const payload = {
    event_code: document.getElementById('ef-code').value.trim(),
    name: document.getElementById('ef-name').value.trim(),
    venue: document.getElementById('ef-venue').value.trim(),
    category: document.getElementById('ef-category').value,
    event_datetime: toIsoUtc(document.getElementById('ef-datetime').value),
    ticket_price: document.getElementById('ef-price').value,
    seats_available: Number(document.getElementById('ef-seats').value),
  };
  const submitBtn = document.getElementById('eventFormSubmit');
  setButtonLoading(submitBtn, true);
  try {
    if (id) {
      await api.put(`/api/events/${id}`, payload);
      ctx.showToast('Event updated.', 'success');
    } else {
      await api.post('/api/events', payload);
      ctx.showToast('Event created.', 'success');
    }
    resetEventForm();
    await loadAdminEvents();
    await loadEvents();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  } finally {
    setButtonLoading(submitBtn, false);
  }
}

async function startEdit(eventId) {
  try {
    const events = await api.get('/api/events');
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    document.getElementById('ef-id').value = event.id;
    document.getElementById('ef-code').value = event.event_code;
    document.getElementById('ef-name').value = event.name;
    document.getElementById('ef-venue').value = event.venue;
    document.getElementById('ef-category').value = event.category;
    document.getElementById('ef-datetime').value = toLocalInput(event.event_datetime);
    document.getElementById('ef-price').value = event.ticket_price;
    document.getElementById('ef-seats').value = event.seats_available;
    document.getElementById('eventFormTitle').textContent = 'Edit event';
    document.getElementById('eventFormSubmit').innerHTML = '<i class="bi bi-check-lg me-1"></i>Update event';
    document.getElementById('eventFormCancel').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}

function resetEventForm() {
  document.getElementById('eventForm').reset();
  document.getElementById('ef-id').value = '';
  document.getElementById('eventFormTitle').textContent = 'Create event';
  document.getElementById('eventFormSubmit').innerHTML = '<i class="bi bi-plus-lg me-1"></i>Create event';
  document.getElementById('eventFormCancel').hidden = true;
}

// --- Add seats modal (replaces window.prompt) -----------------------------

async function openSeatsModal(eventId) {
  try {
    const events = await api.get('/api/events');
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    seatsModalEvent = event;
    document.getElementById('seatsModalEvent').textContent =
      `${event.name} — currently ${event.seats_available} seats available`;
    const input = document.getElementById('seatsInput');
    input.value = 1;
    input.classList.remove('is-invalid');
    seatsModal.show();
    setTimeout(() => input.focus(), 150);
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}

async function onSeatsSubmit(event) {
  event.preventDefault();
  if (!seatsModalEvent) return;
  const input = document.getElementById('seatsInput');
  const seats = Math.floor(Number(input.value));
  if (!Number.isFinite(seats) || seats < 1) {
    input.classList.add('is-invalid');
    return;
  }
  const submitBtn = document.getElementById('seatsSubmit');
  setButtonLoading(submitBtn, true);
  try {
    await api.post(`/api/events/${seatsModalEvent.id}/add-seats`, { seats });
    ctx.showToast(`Added ${seats} seat${seats === 1 ? '' : 's'}.`, 'success');
    seatsModal.hide();
    await loadAdminEvents();
    await loadEvents();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  } finally {
    setButtonLoading(submitBtn, false);
  }
}

// --- Delete (uses the shared confirm dialog instead of window.confirm) ----

async function deleteEvent(eventId) {
  const ok = await ctx.confirm(
    'Delete event?',
    'This will permanently remove the event and release its seats. This cannot be undone.',
  );
  if (!ok) return;
  try {
    await api.del(`/api/events/${eventId}`);
    ctx.showToast('Event deleted.', 'secondary');
    await loadAdminEvents();
    await loadEvents();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}
