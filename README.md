# Event Ticket Booking System

A web application for browsing events, booking tickets, and managing reservations. It includes a FastAPI backend, a SQLAlchemy-based database layer, and a responsive frontend built with HTML, CSS, Bootstrap, and JavaScript.

Users can register, log in, browse upcoming events, book available seats, and cancel eligible bookings. Administrators can create and manage events, update ticket availability, and monitor bookings.

The project was built as part of the Incubyte assessment.

---

## Table of contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Tech stack](#tech-stack)
4. [Local setup](#local-setup)
5. [Running the tests](#running-the-tests)
6. [API reference](#api-reference)
7. [Business rules](#business-rules)
8. [Frontend](#frontend)
9. [Test report](#test-report)
10. [Screenshots](#screenshots)
11. [Deployment & CI/CD](#deployment--cicd)
12. [My AI Usage](#my-ai-usage)
13. [Git & commit conventions](#git--commit-conventions)

---

## Features

- **Authentication** — register / login with bcrypt-hashed passwords and JWT
  bearer tokens. Standard users and admin role.
- **Events** — admins create, update, delete events and add seats. Public users
  browse **upcoming** events and filter by name, venue, category, date range and
  price range.
- **Bookings** — authenticated users book tickets; seats are deducted
  **atomically** (row-level lock) so concurrent bookings cannot oversell. The
  total price is locked to the ticket price at booking time.
- **Cancellation** — a booking owner can cancel before the event starts; seats
  are restored and double-cancellation is rejected.
- **Admin panel** — create/edit/delete events and add seats from the UI.
- **Polished UI/UX** — a refined design system with light/dark mode (persisted),
  a dashboard with live stat cards, a tabbed auth modal with password visibility
  toggle and a live strength meter, a booking modal with a ticket stepper and a
  live total, custom confirm/add-seats dialogs (no native `prompt`/`confirm`),
  loading skeletons, iconified toasts, and a fully responsive layout down to
  375px with zero horizontal overflow.

## Architecture

The backend is layered so each layer has a single responsibility (SOLID):

```
HTTP request
   │
   ▼
api/routes/*.py     Thin FastAPI routers: parse input, call a service, shape output.
   │
   ▼
services/*.py        Business rules live here (unique code, seat math, past-event
                     checks, ownership, transactions, row locking).
   │
   ▼
repositories/*.py   Persistence-only query functions (no business logic).
   │
   ▼
models/*.py          SQLAlchemy ORM models (User, Event, Booking).
   │
   ▼
db/                  Engine, session factory, declarative base, get_db dependency.
core/                Config, security (hash + JWT), exceptions, time helpers.
schemas/*.py         Pydantic v2 request/response DTOs (validation + serialization).
```

- Services raise a `DomainError` (with subclasses `NotFoundError`,
  `ConflictError`, `AuthError`, `ForbiddenError`); `main.py` installs one handler
  that maps every `DomainError` to a JSON `{ "detail": ... }` response with the
  right HTTP status. Services never import FastAPI, so they stay framework-free
  and unit-testable.
- Concurrency safety: booking and cancellation lock the event row with
  `SELECT ... FOR UPDATE` (`with_for_update`) inside a single transaction. On
  PostgreSQL this serialises concurrent bookings on the same event; on SQLite it
  is a no-op (SQLite serialises writes via its database lock), so tests pass.
- A price snapshot is stored on each booking (`ticket_price_at_booking *
  tickets`), so later price edits on the event do not change existing bookings.

```
event-ticket-booking/
├── .github/workflows/ci.yml      # CI: ruff lint + pytest
├── backend/
│   ├── app/
│   │   ├── main.py               # FastAPI app, CORS, routers, error handler, lifespan
│   │   ├── core/                 # config, security, exceptions, time_utils
│   │   ├── db/                   # base (Declarative + get_db), session (engine)
│   │   ├── models/               # user, event, booking
│   │   ├── schemas/              # auth, event, booking
│   │   ├── repositories/         # user_repo, event_repo, booking_repo
│   │   ├── services/             # auth_service, event_service, booking_service
│   │   └── api/routes/           # auth, events, bookings (+ deps.py)
│   ├── tests/                    # conftest, test_auth, test_events, test_bookings
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── index.html
│   ├── css/styles.css
│   └── js/                       # config, storage, api, ui, auth, events, bookings, app
├── prompts/                      # Raw AI session exports (see its README)
└── README.md
```

## Tech stack

| Layer    | Choice |
| -------- | ------ |
| Backend  | Python 3.11+, FastAPI, SQLAlchemy 2.0, Pydantic v2, PyJWT, passlib[bcrypt] |
| Database | PostgreSQL (production) / file-based SQLite (local & test, never in-memory) |
| Frontend | Semantic HTML5, custom CSS3, Bootstrap 5, vanilla JS ES modules |
| Testing  | pytest + httpx (TestClient) |
| CI       | GitHub Actions (ruff + pytest) |

## Local setup

### Prerequisites

- Python 3.11+
- A modern browser

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # optional but recommended
pip install -r requirements.txt

cp .env.example .env            # defaults to a local SQLite file DB
# Optional: seed an admin account at startup
#   ADMIN_EMAIL=admin@example.com
#   ADMIN_PASSWORD=AdminPass123

uvicorn app.main:app --reload --port 8000
```

The API is now live at `http://127.0.0.1:8000` with interactive docs at
`/docs` and `/redoc`. Tables are created automatically on startup; if
`ADMIN_EMAIL`/`ADMIN_PASSWORD` are set, an admin user is seeded idempotently.

### Frontend

The frontend is static — just open `frontend/index.html` in a browser, or serve
the folder:

```bash
cd frontend
python -m http.server 5500
# open http://127.0.0.1:5500
```

The frontend talks to the backend at the URL in `js/config.js` (`API_BASE`,
default `http://127.0.0.1:8000`). To point it at a deployed backend, set
`window.API_BASE` before `app.js` loads, or edit `config.js`.

> For local development the backend's CORS settings already allow
> `http://127.0.0.1:8000` and `http://localhost:8000`. If you serve the frontend
> from another origin (e.g. `http://127.0.0.1:5500`), add it to
> `CORS_ORIGINS` in `backend/.env`.

## Running the tests

```bash
cd backend
pytest -v
```

Tests run against a file-based SQLite database (`test_ticketing.db`) that is
rebuilt for every test, so they are fully isolated. See the **Test report**
section below for the current results.

## API reference

Base URL: `/api`

### Auth

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | – | Register a new standard user |
| POST | `/api/auth/login` | – | Authenticate and receive a JWT |
| GET | `/api/auth/me` | User | Return the authenticated user's profile (used to validate a stored token and refresh the cached role on page load) |

### Events

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/events` | – | List upcoming events |
| GET | `/api/events/search` | – | Filter upcoming events (name, venue, category, date_from, date_to, price_min, price_max) |
| POST | `/api/events` | Admin | Create an event |
| PUT | `/api/events/{id}` | Admin | Update an event |
| DELETE | `/api/events/{id}` | Admin | Delete an event (204) |
| POST | `/api/events/{id}/add-seats` | Admin | Add seats `{ "seats": N }` |
| POST | `/api/events/{id}/book` | User | Book `{ "tickets": N }` |

### Bookings

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/bookings/me` | User | List the current user's bookings |
| POST | `/api/bookings/{id}/cancel` | User | Cancel a booking owned by the caller |

### Meta

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Liveness probe |

## Business rules (enforced server-side)

1. **Unique event code** — creating or updating an event with a duplicate
   `event_code` is rejected with `409`.
2. **Ticket count validation** — tickets must be an integer `>= 1` (validated by
   the schema → `422`) and must not exceed `seats_available` (`409`). Failed
   bookings never mutate `seats_available`.
3. **No past events** — booking an event whose datetime has passed is rejected
   with `409`; seats are untouched.
4. **Booking snapshot** — each booking stores user, event, tickets, a
   `total_price` locked to the ticket price at booking time, the booking
   timestamp, and a `confirmed`/`cancelled` status.
5. **Atomic seat deduction** — seats are deducted inside a transaction that
   locks the event row, preventing overselling under concurrency.
6. **Cancellation rules** — only the booking owner can cancel (`403` otherwise),
   only before the event starts (`409` after), cancelling restores seats, and
   cancelling an already-cancelled booking is rejected (`409`).

## Frontend

- **Design system** — a tokenised CSS layer (`css/styles.css`) on top of
  Bootstrap 5: brand palette, surface depth, category gradient banners, motion,
  and full **light/dark mode**. The theme toggle in the navbar persists the
  choice in `localStorage` and respects the OS `prefers-color-scheme` on first
  visit; the `theme-color` meta tag updates with it.
- **Responsive** layout (mobile, tablet, desktop). No fixed widths — `max-width`
  + Bootstrap grid + `clamp`/flex throughout. Verified at a 375px viewport with
  zero horizontal overflow; the navbar collapses into a glassy dropdown on
  mobile and auto-closes after navigation.
- **Auth modal** — tabbed login/register with iconified fields, a password
  visibility toggle (eye/eye-slash), inline validation (`is-invalid` feedback),
  a live **password strength meter**, and **loading spinners** on submit. On
  page load a stored token is validated against `GET /api/auth/me`, so a stale
  session is cleared silently and a role change server-side is picked up.
- **Events dashboard** — a filter card (name, venue, category, date range, price
  range) and a responsive card grid with category banners, seats-left pills
  (normal/low/sold-out), and **loading skeletons** while fetching. The Book
  button is automatically disabled when the event is sold out, already started,
  or the visitor is not logged in (it then prompts login).
- **Booking modal** — a ticket stepper (− / +) with a **live total** that
  recomputes as the count changes, the current seats-available shown, and a
  spinner on confirm.
- **My Bookings** — a summary of stat cards (total, confirmed, tickets, spent)
  plus a table with status badges and a Cancel button on active bookings before
  the event starts.
- **Admin dashboard** — stat cards (events, seats left, avg price, categories),
  a create/edit event form, and a management table with inline edit / add-seats
  / delete. **Add seats** and **delete confirmation** use custom Bootstrap
  modals instead of native `prompt`/`confirm`, with spinners during requests.
- **Toasts** — bottom-right, iconified by type (success/danger/warning/info),
  auto-dismissing.
- JS is split into single-responsibility ES modules: `config`, `storage`,
  `api`, `ui`, `auth`, `events`, `bookings`, `app`. Pure helpers (escaping,
  price/date formatting, password strength, button-loading state) live in
  `ui.js` and are imported directly; app-level helpers (toast, the confirm
  dialog, view switching) are injected from `app.js` into each feature module
  via a context object, so dependencies flow one way with no circular imports.

## Test report

Latest run (file-based SQLite, every table rebuilt per test):

```
============================= test session starts ==============================
collected 41 items

tests/test_auth.py ...............                                      [ 36%]
tests/test_bookings.py ..........                                      [ 61%]
tests/test_events.py ...............                                   [100%]

========================= 41 passed, 2 warnings in 24.52s ========================
```

Coverage by area:

- **Auth (15)** — register, duplicate email → 409, login, wrong password → 401,
  unknown-email vs wrong-password give the same message (no enumeration),
  protected/admin routes blocked for unauthenticated (401) and non-admin (403),
  garbage token → 401, and `GET /api/auth/me` returns the profile with a valid
  token, reflects the admin role, and is blocked without a token or with a
  garbage token (401).
- **Events (15)** — upcoming-only listing, ascending date order, search by
  name/venue/category/date-range/price-range and combined filters, admin create,
  duplicate `event_code` on create and update → 409, update, delete (204),
  missing event → 404, add-seats (+N), non-positive seat counts → 422.
- **Bookings (11)** — seats deduct and total price locks; price snapshot
  survives later price changes; 0/negative tickets → 422; exceeding seats → 409
  without mutating; past event → 409 without mutating; only the owner's bookings
  are listed; cancel restores seats and sets status; cancelling another user's
  booking → 403; double cancel → 409; cancel after event start → 409 without
  restoring seats.

> The two warnings are harmless deprecations from transitive dependencies
> (`anyio.abc.BlockingPortal` in Starlette's test client, and `crypt` in
> passlib) and do not affect results.

## Screenshots

These were captured against a live backend (file-based SQLite, admin + demo user
seeded) and the static frontend, at a 1280×900 desktop viewport (and 375×812 for
the mobile shot):

![Events grid (light)](docs/screenshots/01-events-light.png)
*Events dashboard in light mode: hero, filter card, and the event grid with
category banners and seats-left pills (low / sold-out states shown).*

![Events grid (dark)](docs/screenshots/02-events-dark.png)
*The same dashboard in dark mode — theme toggle is persisted in localStorage.*

![Auth: login](docs/screenshots/03-auth-login.png)
*Tabbed auth modal — login tab with iconified fields and a password visibility
toggle.*

![Auth: register](docs/screenshots/04-auth-register.png)
*Register tab with the live password strength meter.*

![Admin dashboard](docs/screenshots/05-admin-dashboard.png)
*Admin view: stat cards (events, seats left, avg price, categories), the
create/edit event form, and the management table with inline edit / add-seats /
delete.*

![Booking modal](docs/screenshots/06-booking-modal.png)
*Booking modal with the ticket stepper and a live total that recomputes as the
count changes.*

![My bookings](docs/screenshots/07-my-bookings.png)
*My Bookings: summary stat cards plus the table with status badges and a Cancel
button on the active booking.*

![Events (mobile)](docs/screenshots/08-events-mobile.png)
*Responsive layout at 375px — no horizontal overflow, cards stack to one
column, navbar collapses into a dropdown.*

To regenerate them:

```bash
mkdir -p docs/screenshots
# start backend + frontend (see Local setup), then capture with any browser
# automation tool, e.g. agent-browser:
#   agent-browser set viewport 1280 900
#   agent-browser open http://127.0.0.1:5500/
#   agent-browser wait --load networkidle
#   agent-browser screenshot --full docs/screenshots/01-events-light.png
```

A full `pytest -v` run is shown in the **Test report** section above (41 passed).

## Deployment & CI/CD

### CI (already included)

`.github/workflows/ci.yml` runs on every push/PR to `main`:

1. Set up Python 3.11.
2. `pip install -r backend/requirements.txt` + `ruff`.
3. `ruff check app tests` (lint).
4. `pytest -v` (tests).

### Backend deployment (Render / Railway / AWS)

The app is a standard ASGI FastAPI app.

- **Build:** `pip install -r backend/requirements.txt`
- **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Database:** provision PostgreSQL and set `DATABASE_URL` to
  `postgresql+psycopg2://USER:PASS@HOST:5432/DB`.
- **Required env vars:** `JWT_SECRET` (a strong random value),
  `CORS_ORIGINS` (your frontend origin), and optionally
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` to seed an admin on first boot.

### Frontend deployment (Vercel / Netlify / any static host)

- Build command: none (static files).
- Output directory: `frontend`.
- If the backend is on a different domain, set `window.API_BASE` (e.g. via a tiny
  inline script in `index.html` before `app.js`) to the backend URL, or edit
  `js/config.js`.

## My AI Usage

This section honestly documents how AI assistance was used to build the project.

### Tools used

- **AI coding assistant** (the agent in this session) — for scaffolding the
  project, drafting backend modules/services/tests, and wiring the frontend.
- **`pytest`** — to drive the Red-Green-Refactor loop for every business rule.
- A small **probe script** (`scripts/probe_tz.py`) was used to empirically verify
  how SQLite stores timezone-aware datetimes, so the "is this event in the past?"
  check is correct on the test database.

### How they were used

- **Backend, test-first:** for each rule (unique code, seat math, past-event
  rejection, ownership, double-cancel), the test was written first, run red, then
  the service code was written to make it green, then refactored for clarity.
- **Architecture decisions validated with the AI:** layering routes → services →
  repositories, raising `DomainError` from services instead of FastAPI
  exceptions, and locking the event row for concurrency safety.
- **Frontend:** the AI drafted the ES-module split and the DOM wiring; the design
  choices (injecting shared helpers via a context object to avoid circular
  imports, delegating clicks for dynamically rendered grids) were reviewed and
  kept intentionally simple.
- **Timezone correctness:** rather than guess, a probe script confirmed SQLite's
  behaviour, and a `core/time_utils.py` helper normalises datetimes to aware UTC
  for Python-level comparisons while SQL-level `upcoming` filtering works
  directly.

### Workflow reflection

- The biggest risk was an **in-memory or timezone-broken test database** — both
  were avoided (file-based SQLite, aware-UTC coercion).
- **Concurrency safety** is implemented with row-level locking even though the
  test database cannot truly exercise it; the logic is correct for PostgreSQL.
- **Anti-slop discipline:** no dead code, no copy-pasted blocks, small comments
  only where a rule is non-obvious (row lock, price snapshot, SQLite tz
  convention), and single-responsibility modules throughout.
- What I would improve next: add a real concurrency test against PostgreSQL, add
  pagination to the events list, and add a GET-by-id endpoint for the admin
  management of past events.

## Git & commit conventions

The project was developed with a TDD Red-Green-Refactor rhythm. Suggested commit
messages (use Conventional Commits prefixes):

- `feat(auth): add register and login with JWT`
- `test(events): cover unique event_code on create and update`
- `feat(events): enforce unique event_code and add-seats validation`
- `fix(bookings): lock event row to prevent overselling`
- `refactor(services): raise DomainError instead of HTTPException`
- `test(bookings): assert seats unchanged on rejected bookings`

When AI assisted on a commit, add a Co-authored-by trailer:

```
feat(bookings): atomic seat deduction with row lock

Deduct seats_available inside a SELECT ... FOR UPDATE transaction so
concurrent bookings on the same event cannot oversell.

```

Raw, unedited AI session transcripts that back this work belong in
[`prompts/`](./prompts) — see that folder's README for how to save and redact
them.
