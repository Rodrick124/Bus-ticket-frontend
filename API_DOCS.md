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
when `VITE_API_BASE_URL` is set, through `src/api/live.ts`. Otherwise the pages use the demo in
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
| routes | `/routes` (public list), `/routes/managed`, `/routes/:id` (patch, archive, status, stops) | Client ready (module 5). Connected: an operator's page lists its routes (`GET /routes?operator=`), without prices until trips exist. The Routes page and home page still use demo routes, because they need fares and operator counts from trips (module 6) |
| schedules, trips, search | `/schedules`, `/trips` | **Backend ready, not connected** (module 6; no client yet). Demo. Trips carry `boarding` and `dropping` stations and `busName`; search filters by departure and arrival time, departure station and free seats on the page, and should move to the server when connected |
| seats, seat holds | `/seat-locks` | **Backend ready, not connected** (module 7). Demo in `src/api/checkout.js`. The page expects `holdSeats({ tripId, seats, replace })` → `{ holdId, tripId, seats, expiresAt }`, `getHold(holdId)` (`HOLD_EXPIRED` when gone), `releaseHold(holdId)`, and `getTrip(id, { holdId })` showing other passengers' holds as `held`. Hold length: `config.seatHoldMinutes` until the backend sends `expiresAt` |
| bookings | `/bookings` | **Backend ready, not connected** (module 8). It takes a `lockId` with an `X-Seat-Lock-Token` header, and passengers with `fullName`. Demo. `createBooking` now also sends `passengers: [{ seat, name }]`, `paymentChoice: 'online' \| 'agency'` and `holdId`; field errors for a passenger use the name `passenger-<seat>` |
| payments, refunds | `/payments`, `/refunds`, `/webhooks` | **Backend ready, not connected** (module 9). The provider is still to be chosen (PRD decision 17). Demo in `src/api/checkout.js`. The payment history and receipts expect `listPayments()` and `getPaymentRecord(id)` (`PaymentRecord` in `src/types/domain.ts`), from `src/api/account.js`. The page expects `startPayment(reference, { method, phone })`, `getPayment(id)` (asked every 3 seconds while `pending`), `cancelPayment(id)`; statuses `pending`, `successful`, `failed`, `cancelled`. Only the server marks a booking paid. `previewSettlePayment` is a review tool and goes away |
| tickets, ticket checks | `/tickets`, `/tickets/verify`, `/tickets/board` | **Backend module exists, not connected.** Demo, in `src/api/agency.js` (`verifyTicket`, `boardTicket`, with the backend's result names). The backend checks its own signed QR codes and ticket numbers, so it is connected with the booking flow. A paid booking is shown as a ticket; its QR code holds only the reference until the backend issues a ticket token. The PDF is made in the browser (jsPDF) |
| notifications | `/notifications` (list, `/:id/read`, `/read-all`, `/preferences`) | **Connected** (workstream 10): the list, the number in the menu, marking as read, and email and text message preferences. The page groups the backend's nine types into three topics and sends only what changed. Limits: the newest 100 are loaded; the backend writes the texts in English only, so French pages show a French title and an English text; notifications do not link to their booking until bookings are connected (`data.bookingId`). Not used: `/unread-count`, delete, and the `in_app` channel |
| dashboards, analytics, settings | `/analytics` (in progress) | Demo. The backend's analytics module was still being written on 2026-12-21. Settings has no module yet: the admin settings page (rules, message templates, security) is demo only and says so when the backend is connected. The passenger overview counts its totals from the bookings list |
| real-time (Socket.IO) | `/socket.io`, on the API's host | **Connected** (workstream 10), see "Live updates" in the README. Rooms: `trip:<id>`, `booking:<id>`, `operator:<id>` (its staff), `admin`, and the personal room. Events: `seats:changed`, `trip:updated`, `booking:updated`, `notification:new`, `alert`, `session:ended`. **Trips and bookings are still demo data**, so for now only notifications and admin alerts visibly change pages; the trip, booking and seat events take effect once those are connected, without more work on the pages |

Update this table whenever a backend module is finished and its frontend service is switched to
live.

## How failures reach pages

The backend sends a status and a message, with no error code. `src/services/errors.ts` picks the
code pages translate:

| Backend | Code |
|---|---|
| 401 on `/auth/login` | `BAD_CREDENTIALS` |
| 401 elsewhere, after one failed renewal | `UNAUTHENTICATED` |
| 403 "Please verify your email address first" | `UNVERIFIED` |
| 403 "Your account is …" | `ACCOUNT_BLOCKED` |
| other 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 400, 409 or 422 with `errors` | `VALIDATION`, with `fields` (`fullName` becomes `name`) |
| 400 "… link is invalid or has expired" | `INVALID_LINK` |
| 409 "Cannot …: still in use by …" | `IN_USE` |
| 409 without `errors` | `CONFLICT` |
| 413, 423, 429 | `FILE_TOO_LARGE`, `ACCOUNT_LOCKED`, `TOO_MANY_REQUESTS` |
| 5xx, no answer, timeout | no code, so the page offers to try again |

If the backend changes one of these messages, change the matching pattern in `errors.ts`. Error
codes in the backend's responses would remove this dependency.
