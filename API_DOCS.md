# Backend integration status

The frontend talks to the backend in `d:\Pojects\Bus-ticket-backend`. Its full, current API reference
is served by the backend itself at `/api/v1/docs` (OpenAPI, in development), so this file only tracks **which frontend
features are connected** and which still use the browser-only demo.

- **Base URL:** `VITE_API_BASE_URL`, for example `http://localhost:5000/api/v1`
- **Responses:** `{ success, message, data, meta }`. Lists put paging in `meta`.
- **Auth:** `POST /auth/login` returns a short-lived `accessToken`, kept in memory only. The refresh
  token is an `HttpOnly` cookie. When a request gets `401`, the client calls
  `POST /auth/refresh-token` once and retries. Requests are sent with credentials, so the backend's
  `CORS_ORIGINS` must list the frontend's address.
- **Roles:** `passenger`, `operator`, `agent`, `admin`, `super_admin`. The backend checks
  permissions on every request. The frontend only hides what a role cannot use.

## Status by service

Each backend area has a typed client in `src/services/` (`auth.api.ts`, `users.api.ts` and so on).
"Client ready" means that file covers every endpoint. "Pages connected" means the pages use it
when `VITE_API_BASE_URL` is set, through `src/api/live.ts` and `src/api/liveBooking.ts`. Otherwise the pages use the demo in
`src/api/`, which is marked in the code with `INTEGRATION PLACEHOLDER` and the backend module
number.

| Frontend service | Backend endpoints | Status |
|---|---|---|
| auth | `/auth/register`, `/login`, `/logout`, `/logout-all`, `/refresh-token`, `/me`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `/change-password`, `/phone/send-code`, `/phone/verify` | Client ready. Pages connected: register, sign in, session on reload, sign out, verify email and resend the link, forgot and reset password, staff invitations (`/set-password`), change password, sign out everywhere, phone check |
| users | `/users/me` (get, patch, avatar), `/users` (list, create), `/users/:id`, `/users/:id/status`, `/users/:id/role` | Client ready. Pages connected: own profile (name, email, phone, picture). Changing the email or phone sends the current password. Admin accounts pages connected (workstream 9): list with role, status and search filters (server pages of 20), account page, status and role changes, new admin logins (`POST /users`). New operator staff go to `POST /operators/:id/staff` and new agents to `POST /agents` |
| operators | `/operators` (list, apply), `/operators/me`, `/operators/:id` (get, patch, logo, documents, resubmit, staff, approve, reject, suspend, reactivate) | Client ready. Pages connected: a passenger's application (`POST /operators`, `GET /operators/me`), the public operators list and operator page (`GET /operators`, `GET /operators/:id`). Operator dashboard connected (workstream 7): `operators/me`, patch, logo, documents (upload, download, remove), resubmit, staff. Admin review connected (workstream 9): list with status and search, the application with its owner (`GET /users/:id`), document downloads, approve, reject and suspend (with a reason), reactivate; staff, stations and agents of approved operators. **Missing in the backend:** a way for admins to create an operator directly (`POST /operators` is the passenger's application); the demo offers it |
| stations | `/stations` (public list), `/stations/managed`, `/stations/:id` (CRUD, archive) | Client ready. Connected: the search box suggests stations from `GET /stations`; a station's city name becomes the city ID (accents removed, lower case). The operator's Stations page uses `/stations/managed` and the CRUD routes; removing archives the station |
| agents | `/agents/me`, `/agents`, `/agents/:id` | The operator's Agents page lists, adds, edits, assigns and (de)activates agents. The agent dashboard shows the agent's station from `/agents/me` |
| audit | `/audit-logs` | Connected: the admin overview's recent changes and the audit log page (action, from and to filters; days are Cameroon days) |
| buses, seat layouts | `/buses`, `/buses/:id` (patch, archive, seat-layout, status, images) | Client ready (module 4). Pages still use the demo fleet until workstream 7 |
| routes | `/routes` (public list), `/routes/managed`, `/routes/:id` (patch, archive, status, stops) | Client ready (module 5). Connected: the home page, Routes page, operator pages and the city list. Prices belong to trips, so routes show none. The operator dashboard has no routes page yet |
| trips, search | `/trips/search`, `/trips/:id`, `/trips/:id/seats`, `/trips/managed` | **Connected** for passengers: search, trip details and seat plans, for the part of the route between the chosen cities (`from` and `to` stay in the page address). Filters and sorting happen on the page, over at most 1,000 trips. `/trips/managed` only fills the departure choice of the ticket check. Creating and changing trips, and `/schedules`, are **not connected**: the operator dashboard shows demo trips |
| seats, seat holds | `/trips/:id/seat-locks`, `/seat-locks/:id` (get, extend, release) | **Connected.** Holding needs an account, so visitors sign in on the seat page. The lock token stays in the browser tab (`sessionStorage`). The checkout offers more time in the last two minutes, as often as the server allows |
| bookings | `/bookings` (create, list), `/:id`, `/reference/:reference`, `/:id/cancel`, `/:id/ticket`, `/:id/payments` | **Connected** for passengers, with an `Idempotency-Key` so a repeated request books once. Paid bookings can be cancelled until the server's limit, and the page first shows what is returned. The agency and admin booking pages, and recording cash at the counter, are **not connected** (demo) |
| payments, refunds | `/payments` (list, get, verify, simulate), `/refunds` (list) | **Connected**: starting a payment, following it, history and receipts. The page asks every 6 seconds, or every 15 while live updates work. Providers send people back to `/payments/return?reference=…`. While the backend uses pretend providers, the page offers buttons to approve or decline. There is no cancel endpoint: a waiting payment ends by itself. **Not tried with a real provider** |
| tickets, ticket checks | `/tickets/verify`, `/tickets/board` | **Connected**: the QR code holds the server's signed code, and staff can type the ticket number (`TK-…`). The booking reference is not accepted. Agents can't choose a departure, because `/trips/managed` needs `trips:manage` |
| notifications | `/notifications` (list, `/:id/read`, `/read-all`, `/preferences`) | **Connected** (workstream 10): the list, the number in the menu, marking as read, and email and text message preferences. The page groups the backend's nine types into three topics and sends only what changed. Limits: the newest 100 are loaded; the backend writes the texts in English only, so French pages show a French title and an English text. Each links to its booking (`data.bookingId`). Not used: `/unread-count`, delete, and the `in_app` channel |
| dashboards, analytics, settings | `/analytics` (in progress) | Demo. The backend's analytics module was still being written on 2026-12-21. Settings has no module yet: the admin settings page (rules, message templates, security) is demo only and says so when the backend is connected. The passenger overview counts its totals from the bookings list |
| real-time (Socket.IO) | `/socket.io`, on the API's host | **Connected** (workstream 10), see "Live updates" in the README. Rooms: `trip:<id>`, `booking:<id>`, `operator:<id>` (its staff), `admin`, and the personal room. Events: `seats:changed`, `trip:updated`, `booking:updated`, `notification:new`, `alert`, `session:ended`. Seat plans, trips, bookings and payments of passengers change with them. The staff and admin booking pages are demo data and do not |

Update this table whenever a backend module is finished and its frontend service is switched to
live.

**Settings to check in the backend:** a booking must be paid within 15 minutes by default, which is
too short to pay at the agency's counter. Raise that limit before offering it. The default limit of
300 requests in 15 minutes for each address can be low for many people behind one connection.

## How failures reach pages

The backend sends a status and a message, and an error code only for a few problems. `src/services/errors.ts` picks the
code pages translate:

| Backend | Code |
|---|---|
| 401 on `/auth/login` | `BAD_CREDENTIALS` |
| 401 elsewhere, after one failed renewal | `UNAUTHENTICATED` |
| 403 "Please verify your email address first" | `UNVERIFIED` |
| 403 "Your account is …" | `ACCOUNT_BLOCKED` |
| other 403 | `FORBIDDEN` |
| 409 with an error code `SEAT_UNAVAILABLE` or `PAYMENT_IN_PROGRESS` | `SEATS_TAKEN` (with the seats), `PAYMENT_IN_PROGRESS` |
| 409, by its message, on trips, bookings and payments | `BOOKING_CLOSED`, `ALREADY_BOOKED`, `HOLD_EXPIRED`, `PAYMENT_CLOSED`, `INVALID_STATUS`, `CANCEL_CLOSED` |
| 404 for a trip, booking or seat lock | `TRIP_NOT_FOUND`, `BOOKING_NOT_FOUND`, `HOLD_EXPIRED` |
| 422 "… payments are not available" | `METHOD_UNAVAILABLE` |
| 404 | `NOT_FOUND` |
| 400, 409 or 422 with `errors` | `VALIDATION`, with `fields` (`fullName` becomes `name`) |
| 400 "… link is invalid or has expired" | `INVALID_LINK` |
| 409 "Cannot …: still in use by …" | `IN_USE` |
| 409 without `errors` | `CONFLICT` |
| 413, 423, 429 | `FILE_TOO_LARGE`, `ACCOUNT_LOCKED`, `TOO_MANY_REQUESTS` |
| 5xx, no answer, timeout | no code, so the page offers to try again |

If the backend changes one of these messages, change the matching pattern in `errors.ts`. Error
codes in the backend's responses would remove this dependency.
