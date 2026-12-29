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
when `VITE_API_BASE_URL` is set, through `src/api/live.ts` and the `live*.ts` files next to it. Otherwise the pages use the demo in
`src/api/`, which is marked in the code with `INTEGRATION PLACEHOLDER` and the backend module
number.

| Frontend service | Backend endpoints | Status |
|---|---|---|
| auth | `/auth/register`, `/login`, `/logout`, `/logout-all`, `/refresh-token`, `/me`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `/change-password`, `/phone/send-code`, `/phone/verify` | Client ready. Pages connected: register, sign in, session on reload, sign out, verify email and resend the link, forgot and reset password, staff invitations (`/set-password`), change password, sign out everywhere, phone check |
| users | `/users/me` (get, patch, delete, avatar), `/users` (list, create), `/users/:id`, `/users/:id/status`, `/users/:id/role` | Client ready. Pages connected: own profile (name, email, phone, picture), and deleting one's own passenger account (`ACCOUNT_HAS_…` codes say what is still open). Changing the email or phone sends the current password. Admin accounts pages connected (workstream 9): list with role, status and search filters (server pages of 20), account page, status and role changes, new admin logins (`POST /users`). New operator staff go to `POST /operators/:id/staff` and new agents to `POST /agents` |
| operators | `/operators` (list, apply), `/operators/me`, `/operators/:id` (get, patch, logo, documents, resubmit, staff, approve, reject, suspend, reactivate) | Client ready. Pages connected: a passenger's application (`POST /operators`, `GET /operators/me`), the public operators list and operator page (`GET /operators`, `GET /operators/:id`). Operator dashboard connected (workstream 7): `operators/me`, patch, logo, documents (upload, download, remove), resubmit, staff. Admin review connected (workstream 9): list with status and search, the application with its owner (`GET /users/:id`), document downloads, approve, reject and suspend (with a reason), reactivate; staff, stations and agents of approved operators. Administrators can also add a company with its first account (`POST /admin/operators`); the owner chooses a password from an email |
| stations | `/stations` (public list), `/stations/managed`, `/stations/:id` (CRUD, archive) | Client ready. Connected: the search box suggests stations from `GET /stations`; a station's city name becomes the city ID (accents removed, lower case). The operator's Stations page uses `/stations/managed` and the CRUD routes; removing archives the station. Administrators use the same page for one company (`operator`, `operatorId`), or for the shared stations (no `operatorId`) |
| agents | `/agents/me`, `/agents`, `/agents/:id` | The operator's Agents page lists, adds, edits, assigns and (de)activates agents. The agent dashboard shows the agent's station from `/agents/me`. Administrators use the same page for one company |
| audit | `/audit-logs` | Connected: the admin overview's recent changes and the audit log page (action, from and to filters; days are Cameroon days). The action codes and their texts are in `src/constants/auditActions.ts` and `auditAction` in the language files; a new code is shown as it is |
| buses, seat layouts | `/buses`, `/buses/:id` (patch, archive, seat-layout, status, images) | **Connected** for operators, and for administrators who choose a company: add, edit, seat plan with VIP and premium rows, photos (10 at most), status with a reason, archive. The seat plan cannot change while the bus has coming trips. A new or existing bus can take one of the standard plans of 30, 70 or 80 seats (`seatModel`; `SEAT_MODELS` in `src/domain/seatPlans.ts` copies `GET /buses/seat-models`). A layout with several aisles, gaps or row letters cannot be drawn by the editor, which says so before replacing it. The backend has no drivers |
| routes | `/routes` (public list), `/routes/popular`, `/routes/managed`, `/routes/:id` (patch, archive, status, stops) | **Connected**: popular routes on the home page, with the lowest fare and number of companies (when no trip is on sale soon, the page shows destinations instead), the Routes page, operator pages and the city list, and the operator's own routes (administrators: one company's) with their stops, order and boarding or drop-off rules. A change of both length and stops is sent in steps, because the backend checks them apart |
| trips, search | `/trips/search`, `/trips/:id`, `/trips/:id/seats`, `/trips/managed`, `/trips` (create), `/trips/:id` (patch), status, bus | **Connected**: passengers search and see seat plans for the part of the route between the chosen cities (`from` and `to` stay in the page address). Filters and sorting happen on the page, over at most 1,000 trips. Operators, and administrators for any company, add trips, record boarding, departure and arrival, delay, cancel, change the bus and prices, also for parts of the route (`segmentFares`, which replaces the whole list), and stop sales. Not offered: changing single stops of a trip, and part prices when a trip is added by hand (they can be set on the trip afterwards) |
| schedules | `/schedules`, `/schedules/:id` (patch, archive, status, generate-trips) | **Connected** for operators, and for administrators who choose a company: weekly schedules or chosen dates, prices for parts of the route, pausing, and making trips up to 92 days ahead. The backend adds later trips after the last day that has them (`generatedUntil`), so after changing chosen dates the page asks for the missing ones itself. Not offered: `pointOverrides` |
| seats, seat holds | `/trips/:id/seat-locks`, `/seat-locks/:id` (get, extend, release) | **Connected.** Holding needs an account, so visitors sign in on the seat page. The lock token stays in the browser tab (`sessionStorage`). The checkout offers more time in the last two minutes, as often as the server allows |
| bookings | `/bookings` (create, list), `/:id` (get, patch), `/reference/:reference`, `/:id/confirm`, `/:id/cancel`, `/:id/ticket`, `/:id/payments` | **Connected** for passengers, with an `Idempotency-Key` so a repeated request books once, and for operators and agents: search, counter bookings paid in cash or later, recording cash, correcting names, ID numbers and contact, cancelling with the refund the backend decides. Administrators use the same pages for every company, with a company filter, and must give a reason to cancel. Each passenger can have an `idNumber`, which is optional; there is no type of document, and no way for a company to require it. **The backend has no** way to move a booking to another trip or seat, or to take mobile money at the counter |
| payment accounts | `/payment-accounts`, `/:id` (patch), `/:id/verify`, `/reject`, `/activate`, `/suspend` | **Connected**: companies add the MTN and Orange merchant account passengers pay into, and correct it until it is first used. Administrators check, refuse, start and suspend accounts. The credentials are only ever sent, never shown. Not offered: a notification address or signing secret per account (`webhook`), and card accounts |
| commission | `/commissions/balance`, `/statement`, `/rates`, `/settlements`, `/adjustments`, `/reports/commissions` | **Connected**: companies see their balance, statement (also as CSV) and payments, and record a payment. Administrators set the rates, decide whether cash sales carry commission too (`includeCash`), confirm or refuse payments and correct balances, on `/admin/fees`. In the demo that page still shows the old service fees. Not offered: `/commissions` and `/commissions/ledger` as lists of their own |
| reconciliation | `/reconciliations` | **Not connected.** It needs the providers' own transaction reports, whose format is not known yet |
| payments, refunds | `/payments` (list, get, verify, simulate), `/payments/:id/refunds`, `/refunds` (list, `/:id/complete`, `/:id/retry`) | **Connected**: starting a payment, following it, history and receipts. The page asks every 6 seconds, or every 15 while live updates work. Providers send people back to `/payments/return?reference=…`. While the backend uses pretend providers, the page offers buttons to approve or decline. There is no cancel endpoint: a waiting payment ends by itself. Operators record refunds as paid out and retry refused ones; agents may not. Operators have a payments page for their company (`/operator/payments`). Administrators have the same page and a refunds page for every company, and can refund more once a booking has ended. A coming booking is cancelled first, because the backend keeps its seats taken after a refund alone. Payments and refunds only carry the booking's ID, so those pages ask for each booking once and show 10 rows **Not tried with a real provider** |
| tickets, ticket checks | `/tickets`, `/tickets/verify`, `/tickets/board` | **Connected**: the QR code holds the server's signed code, and staff can type the ticket number (`TK-…`). The booking reference is not accepted. The passenger list of a trip boards people too. Boarding cannot be undone |
| notifications | `/notifications` (list, `/:id/read`, `/read-all`, `/preferences`) | **Connected** (workstream 10): the list, the number in the menu, marking as read, and email and text message preferences. Passengers choose by topic, companies and administrators by type of email; only what changed is sent. The page asks for 15 at a time, and `/unread-count` gives the number in the menu. The backend writes texts, emails and tickets in the language saved on the account (`language`, on every role's account page), or on the booking for counter sales. Titles follow the site's language, and saved texts keep the language they were sent in. Companies and administrators have their own types, and each one opens the booking, refund, company, account or payment it is about. Agents receive none. Limit: the list does not say which language a text is in, so the page assumes the account's. Not used: delete, and the `in_app` channel |
| dashboards, analytics, settings | `/operator/dashboard`, `/agent/dashboard`, `/admin/dashboard`, `/reports/…`, `/settings` | **Connected** for operators and agents: overviews, daily sales and reports (agents' work, also as CSV, revenue, bookings, routes, trips, payment methods, cancellations). How full each bus was is worked out from `/trips/managed`, because no report has it: the last 30 days, at most 1,000 trips. Administrators see the platform's numbers with charts (`/reports/revenue` by month, `bookings` by day, `routes`, `operators`, `payment-methods`), reports for every company or one, and a comparison (`/reports/operators`). Platform settings (`/settings`, `/settings/bookings`, `/settings/security`) are connected for super admins; message templates exist only in the demo, because the backend has none. The passenger overview counts its totals from the bookings list |
| real-time (Socket.IO) | `/socket.io`, on the API's host | **Connected** (workstream 10), see "Live updates" in the README. Rooms: `trip:<id>`, `booking:<id>`, `operator:<id>` (its staff), `admin`, and the personal room. Events: `seats:changed`, `trip:updated`, `booking:updated`, `notification:new`, `alert`, `session:ended`. Seat plans, trips, bookings and payments change with them, also on the staff pages. The admin pages for bookings, payments and refunds do too |

Update this table whenever a backend module is finished and its frontend service is switched to
live.

**Settings to check in the backend:** a booking must be paid within 15 minutes by default, which is
too short to pay at the agency's counter. Raise that limit on the super admin's settings page. The
limits on unpaid bookings and seats (3 and 10 by default) are on the same page, and stop one person
from blocking a bus for free. The default limit of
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
| 409 with the error code `UNPAID_LIMIT`, when holding seats or booking | `UNPAID_LIMIT` |
| 409, by its message, on trips, bookings and payments | `BOOKING_CLOSED`, `ALREADY_BOOKED`, `HOLD_EXPIRED`, `PAYMENT_CLOSED`, `INVALID_STATUS`, `CANCEL_CLOSED` |
| 409, on buses, routes and trips of an operator | `BUS_BUSY`, `SEATS_MISSING`, `BUS_TOO_SMALL`, `TRIP_TOO_EARLY`, `TRIP_STATUS`, `ROUTE_EXISTS`, `ALREADY_BOARDED`, `PHOTO_LIMIT`, `COMPANY_INACTIVE` |
| 404 for a trip, booking or seat lock | `TRIP_NOT_FOUND`, `BOOKING_NOT_FOUND`, `HOLD_EXPIRED` |
| 422 "… payments are not available" | `METHOD_UNAVAILABLE` |
| 422 with an error code `NO_MERCHANT_ACCOUNT` | `METHOD_NOT_ACCEPTED` |
| 409 and 422, on payment accounts and commission | `MERCHANT_TAKEN`, `CREDENTIALS_REFUSED`, `SETTLEMENT_TOO_HIGH` |
| 404 | `NOT_FOUND` |
| 400, 409 or 422 with `errors` | `VALIDATION`, with `fields` (`fullName` becomes `name`) |
| 400 "… link is invalid or has expired" | `INVALID_LINK` |
| 409 "Cannot …: still in use by …" | `IN_USE` |
| 409 without `errors` | `CONFLICT` |
| 413, 423, 429 | `FILE_TOO_LARGE`, `ACCOUNT_LOCKED`, `TOO_MANY_REQUESTS` |
| 5xx, no answer, timeout | no code, so the page offers to try again |

If the backend changes one of these messages, change the matching pattern in `errors.ts`. Error
codes in the backend's responses would remove this dependency.
