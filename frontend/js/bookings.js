// Bookings: the "My bookings" view, a booking summary, and cancellation.
// Shared app-level helpers (toast, confirm dialog) arrive via initBookings(ctx);
// pure helpers (formatting, escaping) come from ui.js.

import { api } from './api.js';
import { categoryMeta, escapeHtml, formatDateTime, formatFullDateTime, formatPrice } from './ui.js';

let ctx = null;

export function initBookings(sharedCtx) {
  ctx = sharedCtx;
  document.getElementById('refreshBookings').addEventListener('click', loadBookings);
  // Cancel buttons are rendered dynamically; delegate clicks.
  document.getElementById('bookingsBody').addEventListener('click', (event) => {
    const target = event.target.closest('[data-action="cancel"]');
    if (target) cancelBooking(Number(target.dataset.bookingId));
  });
}

export async function loadBookings() {
  try {
    const bookings = await api.get('/api/bookings/me');
    renderBookingsStats(bookings);
    renderBookings(bookings);
  } catch (error) {
    ctx.showToast(error.message, 'danger');
    renderBookings([]);
  }
}

function renderBookingsStats(bookings) {
  const confirmed = bookings.filter((b) => b.status === 'confirmed');
  const cancelled = bookings.filter((b) => b.status === 'cancelled');
  const totalTickets = confirmed.reduce((sum, b) => sum + b.tickets, 0);
  const totalSpent = confirmed.reduce((sum, b) => sum + Number(b.total_price), 0);
  const stats = [
    { label: 'Total bookings', value: bookings.length, icon: 'bi-bag-fill', cls: '' },
    { label: 'Confirmed', value: confirmed.length, icon: 'bi-check-circle-fill', cls: 'cat-2' },
    { label: 'Tickets', value: totalTickets, icon: 'bi-ticket-perforated-fill', cls: 'cat-1' },
    { label: 'Total spent', value: formatPrice(totalSpent), icon: 'bi-currency-rupee', cls: 'cat-3' },
  ];
  document.getElementById('bookingsStats').innerHTML = stats.map((s) => `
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

function renderBookings(bookings) {
  const body = document.getElementById('bookingsBody');
  const empty = document.getElementById('bookingsEmpty');
  const table = document.getElementById('bookingsTable');

  if (!bookings.length) {
    body.innerHTML = '';
    empty.hidden = false;
    table.classList.add('d-none');
    return;
  }
  empty.hidden = true;
  table.classList.remove('d-none');
  body.innerHTML = bookings.map(rowHtml).join('');
}

function rowHtml(booking) {
  const event = booking.event || {};
  const isConfirmed = booking.status === 'confirmed';
  const eventStarted = event.event_datetime
    ? new Date(event.event_datetime) <= new Date()
    : false;
  const canCancel = isConfirmed && !eventStarted;

  const statusClass = isConfirmed ? 'status-confirmed' : 'status-cancelled';
  const statusIcon = isConfirmed ? 'bi-check-circle-fill' : 'bi-x-circle-fill';
  const meta = categoryMeta(event.category);
  const upcomingTag = isConfirmed && !eventStarted
    ? '<span class="badge text-bg-success-subtle border-success-subtle"><i class="bi bi-calendar-event me-1"></i>Upcoming</span>'
    : eventStarted && isConfirmed
      ? '<span class="badge text-bg-secondary-subtle"><i class="bi bi-clock-history me-1"></i>Past</span>'
      : '';
  const cancelButton = canCancel
    ? `<button class="btn btn-sm btn-outline-danger" data-action="cancel" data-booking-id="${booking.id}"><i class="bi bi-x-circle me-1"></i>Cancel</button>`
    : isConfirmed
      ? '<span class="text-muted small"><i class="bi bi-clock me-1"></i>Event started</span>'
      : '<span class="text-muted small">—</span>';

  return `
    <tr>
      <td>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <span class="badge text-bg-primary-subtle border-primary-subtle"><i class="bi ${meta.icon} me-1"></i>${escapeHtml(meta.label)}</span>
          <span class="fw-semibold">${escapeHtml(event.name || 'Event removed')}</span>
        </div>
        <div class="small text-muted mt-1"><i class="bi bi-geo-alt"></i> ${escapeHtml(event.venue || '—')}</div>
        ${upcomingTag ? `<div class="mt-1">${upcomingTag}</div>` : ''}
      </td>
      <td class="small text-muted">${event.event_datetime ? formatFullDateTime(event.event_datetime) : '—'}</td>
      <td class="text-center"><span class="fw-semibold">${booking.tickets}</span></td>
      <td class="fw-semibold">${formatPrice(booking.total_price)}</td>
      <td><span class="badge ${statusClass}"><i class="bi ${statusIcon} me-1"></i>${escapeHtml(booking.status)}</span></td>
      <td class="text-end">${cancelButton}</td>
    </tr>`;
}

async function cancelBooking(bookingId) {
  const ok = await ctx.confirm(
    'Cancel this booking?',
    'Your seats will be released back to the event. This cannot be undone.',
  );
  if (!ok) return;
  try {
    await api.post(`/api/bookings/${bookingId}/cancel`);
    ctx.showToast('Booking cancelled. Seats released.', 'success');
    await loadBookings();
  } catch (error) {
    ctx.showToast(error.message, 'danger');
  }
}
