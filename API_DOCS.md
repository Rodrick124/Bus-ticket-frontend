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

"Live" means the backend has the endpoints. "Demo" means the frontend uses the mock adapter in
`src/api/` until the backend module exists. Each demo service is marked in the code with
`INTEGRATION PLACEHOLDER` and the backend module number.

| Frontend service | Backend endpoints | Status |
|---|---|---|
| auth | `/auth/register`, `/login`, `/logout`, `/logout-all`, `/refresh-token`, `/me`, `/forgot-password`, `/reset-password`, `/verify-email`, `/resend-verification`, `/change-password`, `/phone/send-code`, `/phone/verify` | Live (backend module 1) |
| users | `/users/me` (get, patch, avatar), `/users` (list, create), `/users/:id`, `/users/:id/status`, `/users/:id/role` | Live (module 2) |
| operators | `/operators` (list, apply), `/operators/me`, `/operators/:id` (get, patch, logo, documents, resubmit, staff, approve, reject, suspend, reactivate) | Live (module 3) |
| stations | `/stations` (public list), `/stations/managed`, `/stations/:id` (CRUD, archive) | Live |
| agents | `/agents/me`, `/agents`, `/agents/:id` | Live (module 13, partly) |
| audit | `/audit-logs` | Live |
| buses, seat layouts | — | Demo, waiting for module 4 |
| routes | — | Demo, waiting for module 5 |
| schedules, trips, search | — | Demo, waiting for module 6 |
| seats, seat holds | — | Demo, waiting for module 7 |
| bookings | — | Demo, waiting for module 8 |
| payments, refunds | — | Demo, waiting for module 9 |
| tickets, ticket checks | — | Demo, waiting for module 10 |
| notifications | — | Demo, waiting for module 11 |
| dashboards, analytics, settings | — | Demo, waiting for modules 12 and 14 |
| real-time (Socket.IO) | — | Not connected, waiting for module 15 |

Update this table whenever a backend module is finished and its frontend service is switched to
live.
