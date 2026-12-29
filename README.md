# TranspoHub frontend

A website for booking specific seats on intercity buses in Cameroon. Passengers book online, then
pay online or at the agency. The site is in English and French. The brief is
`Bus-ticket-Frontend.md` (kept out of git); [docs/PRD.md](docs/PRD.md) records the product rules.

The app runs in one of two ways:

- **With the backend** (see [API_DOCS.md](API_DOCS.md)): copy `.env.example` to
  `.env.development.local`, start the backend, then run `npm run dev`. Accounts and sessions
  (register, sign in, staying signed in after a reload, sign out, password reset) use the backend,
  and so do the profile (details, picture, password, phone check), the operators list, operator pages
  and the stations suggested in the search box. The admin pages for operators, accounts and the
  audit log use it too, as do notifications, their preferences and live updates. So does the whole
  way from search to ticket: trips, seat holds, bookings, payments, refunds and ticket checks. The
  operator, agent and admin dashboards use it for everything.
  API_DOCS.md tracks which parts are connected. If your file still says `VITE_API_URL`, rename it to
  `VITE_API_BASE_URL` and add `/v1`, or the app stays in demo mode.
- **As a demo** (without `VITE_API_BASE_URL`): everything is shown, with invented data saved only
  in your browser. Passwords are not saved or checked, so don't use a real one. The sections below
  about agencies and admins describe the demo.

For a production build against the backend, set `VITE_API_BASE_URL` when building. The demo (its pages,
sample agencies, accounts and mock API) is then left out of the files.

## Run it

You need Node.js 22.22 or later.

```sh
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm test` | Runs the Vitest tests: booking rules, mock API, store, components and text |
| `npm run test:watch` | Runs the Vitest tests again whenever a file changes |
| `npm run typecheck` | Checks the TypeScript files |
| `npm run test:e2e` | Builds the demo and tests it in Microsoft Edge |
| `npm run test:live` | Tests the published site with a real backend, database and emails (about a minute) |
| `npm run build` | Checks types, then builds the site into `dist/` |
| `npm run preview` | Serves the built site |

The project uses React 19, Vite 8, Tailwind CSS 4, React Router, Redux Toolkit, Axios, Recharts,
Sonner, date-fns, React Hook Form, Zod, jsPDF, Socket.IO, the Outfit font and
Lucide icons. Vite 8 does not need `esbuild`, and it is not installed.

**TypeScript, step by step.** New code is TypeScript and is checked strictly. Older `.js` and
`.jsx` files still work and are converted as they are changed. Import files with their real
extension (`./time.ts`), because the browser tests load some of them directly in Node.
Component tests start with `// @vitest-environment jsdom`; other tests run in Node.

The logos, icons, colors and font come from the logo kit in `docs/transpohub-logo-kit`. Its usage
guide is `usage-guide/transpohub-usage-guide.pdf`.

The browser tests use a browser you already have. To use Chrome instead, set the
`BROWSER_CHANNEL` environment variable to `chrome`. The tests cover the main journeys, failed
requests, ended sessions, seat conflicts, and automated accessibility checks at 320 and 1280 px.
To run several test files at the same time, build once, then give each `node --test` command its own
`E2E_PORT`.

To see what travelers see when a request fails, follow the instructions in `src/api/preview.js`.

To put the site online, see [Deploy](#deploy).

## Development accounts

The mock API creates these accounts in your browser. They are dummy data from
`src/api/devAccounts.js`.

| Role | Email | Password |
|---|---|---|
| Passenger | `traveler@example.com` | `transpohub-dev-2026` |
| Operator staff (Demo Express) | `agency@example.com` | `transpohub-dev-2026` |
| Ticket agent (Demo Express) | `agent@example.com` | `transpohub-dev-2026` |
| Admin | `admin@example.com` | `transpohub-dev-2026` |
| Super admin | `superadmin@example.com` | `transpohub-dev-2026` |

The mock does not check passwords: any password that follows the backend's rule works (8 to 72
characters, with a letter and a number).

## Roles and access

The roles are the backend's: `passenger`, `operator`, `agent`, `admin` and `super_admin`.
`src/constants/permissions.ts` copies the backend's permission table; keep the two in step. The
guards in `src/components/guards.tsx` use it to decide what people see. The backend still checks
every request.

| Role | Lands on | Can also use |
|---|---|---|
| Passenger | `/passenger/dashboard` | Trips, bookings, tickets, payments, notifications, profile, settings, help, and "Sell tickets" to apply as an operator |
| Operator staff | `/operator/dashboard` | Everything in the operator dashboard. Only the company's owner adds or removes staff |
| Ticket agent | `/agent/dashboard` | Ticket checks, counter sales, departures and boarding, reservations and their daily sales. Not the fleet, schedules, trip changes, stations, staff, company profile or analytics |
| Admin | `/admin/dashboard` | Operators (review applications, approve, refuse, suspend, reactivate), accounts, bookings, fees, analytics, audit log, platform rules and message templates |
| Super admin | `/super-admin/dashboard` | Everything an admin can, plus administrators (add, promote, remove rights), the roles and permissions table and the security settings |

Everyone who is signed in can open the passenger dashboard, because staff also travel.

`/dashboard` and `/admin` lead to the signed-in person's dashboard. `/admin/agencies` leads to
`/admin/operators`. Old `/agency/...` addresses lead to the same page under `/operator/...`. An agent who opens an operator
address gets the same page in their own dashboard, if they have it. The old `/bookings`, `/payments`
and `/profile` addresses lead to the passenger dashboard.

## Passenger dashboard

The overview shows the next trip, recent bookings, payments and notifications, and a search form.
Bookings can be searched, filtered and sorted, and the choices stay in the page address. Paid
bookings have a ticket with a QR code to download or print, and each payment has a receipt.

With the backend, all of this comes from it. The demo makes its notifications from the bookings and sends no emails or text messages. Changing the email or
phone number asks for the current password. Passengers can delete their account in the settings, once
they have no coming trip, payment in progress or refund to receive.

## Live updates

Pages change by themselves when something happens elsewhere: a seat is taken, a trip is delayed, a
booking is paid, a notification arrives.

- `src/services/realtime.ts` keeps one Socket.IO connection, joins the rooms pages ask for, renews
  the sign-in when it expires, and joins the rooms again after a lost connection. Visitors connect
  only while they look at a trip.
- An event only says that something changed. The page then asks the API again, so the API stays the
  source of truth. After a reconnection, pages also ask again, in case they missed something.
- To make a page live, pass `live` to `useLoad` or `Loaded`, with one of the lists in
  `src/domain/liveUpdates.ts`. Pages with `refresh` also update every minute, as a safety net.
- In the demo there is no server: a change made in one tab shows in the other tabs of the browser.
- Set `VITE_SOCKET_URL` only if Socket.IO is on another host than the API.

## Agent dashboard

Ticket agents work at a station of one company. Their dashboard (`src/pages/agent/`) shows:

- **Their station and employee number**, from the backend (`GET /agents/me`).
- **Check tickets** (operators have it too): scan the QR code with the camera, or type the
  reference. The answer says at once whether the passenger may board, and why not. Boarding marks
  every passenger on the ticket, once. The camera uses the browser's own QR reader, or `jsqr` where
  there is none. Without a camera, or when it is blocked, typing the reference still works.
- **Counter booking**: the customer pays later, or now in cash, MTN MoMo or Orange Money (with the
  receipt or transaction number). The booking page has the ticket to print or download.
- **Daily sales**: bookings made, seats, cash and mobile money taken by the agent on a day, each
  payment, and a CSV file.

With the backend, everything here is real. Ticket checks read its signed QR codes and ticket numbers.
At the counter, the customer pays in cash or later; mobile money is only for bookings they make
themselves. Agents see the departures of their own station. The demo's ticket check follows the same rules: boarding opens 3 hours before departure and closes 12 hours after.

## Operator dashboard

The pages are in `src/pages/operator/` (company, stations, staff, agents), and in two versions for
the rest: `src/pages/live/` works with the backend, and `src/pages/agency/` with the demo. `App.jsx`
picks one.

**With the backend:**

- The company profile and logo, verification documents (upload, download, remove before approval),
  stations, staff and ticket agents. Applicants add their documents on the "Sell tickets" page,
  because approval needs at least one.
- Set up in this order: stations, routes with their stops, buses with their seat plan and photos,
  then schedules. A schedule makes trips, and passengers book those.
- Departures: the passenger list with boarding, delays, another bus, prices, stopping sales, and
  cancelling with full refunds.
- Schedules run every week or on chosen dates. A schedule or a trip can have its own prices for parts
  of the route. Without one, a part costs its share of the whole price, by distance.
- Reservations, counter bookings, cash payments and refunds, payments (`/operator/payments`), daily
  sales of the company, and reports with the trips that sold the most. Reports can be downloaded as
  a CSV file that opens in Excel.
- The overview shows buses, free seats today, income, and charts for bookings, income, routes and how
  full each bus was.
- Passengers can have an ID or passport number: optional, at checkout, at the counter and when
  correcting a booking. It shows on the booking and the passenger list.
- The seat plan sets rows, seats on each side of the aisle, a back bench, seats out of use, and rows
  of VIP and premium seats at the front.
- Not possible yet, because the backend has nothing for it: drivers, moving a passenger to another
  trip or seat, and undoing a boarding.

**In the demo,** staff can also give trips a driver, and move passengers. Sample reservations are
added the first time the dashboard opens.

- Changes after departure, or to another trip, need staff to phone the passenger first and record why.
- A move to another trip must keep the same route and price. Seats are never double-booked.
- Payments must equal the amount due, have a new receipt number and arrive before the deadline.

- Agencies manage buses, drivers (one or two per trip) and repeating schedules with their own routes
  and prices. One dated trip can get a new time, bus or driver, or be cancelled.
- If a replacement bus lacks a passenger's seat, staff choose a new one. After a cancelled trip, the
  passenger takes another trip at no extra cost, or a refund.

- Analytics shows fares paid and due (without the service fee), the most booked routes and times, and
  cancelled and expired bookings, by day, week or month of travel.

The mock's checks are not security. The
server must enforce every rule and permission.

## Admin dashboard

Sign in as `admin@example.com`.

- **Operators** (`/admin/operators`): passengers apply to become an operator and upload their
  papers. Applications come first, oldest first. An admin opens one, downloads the documents and
  approves it (only once it has a document; the applicant becomes the owner of the new operator) or
  refuses it with a reason of at least 5 characters, which the company sees. An approved operator can be
  suspended with a reason (no new sales; booked passengers are still served) and reactivated. The
  page also lists the company's staff, stations and agents.
- **Adding an operator directly:** an administrator enters the company and its owner, who gets an email
  to choose a password. The demo has its own, shorter form.
- **Accounts** (`/admin/users`): search, filter by role and status, page by page. An account's page
  sets it active, suspended or closed (with an optional reason) and changes its role between
  passenger, admin and super admin. Operator staff and agents are managed by their company. Nobody
  changes their own account here, and only a super admin changes an admin's. "Add login" creates
  operator staff, agents and (for super admins) admins, who get an email to choose a password.
- **Bookings, fees and analytics**: search every booking and correct it, reverse a payment (which
  cancels the booking), handle late payments and mark refunds as paid; track the service fee each
  operator owes per month; analytics across operators.
- **With the backend, bookings and money of every company:** bookings (find by company, record cash,
  correct names, cancel with a reason, refund more afterwards), payments (`/admin/payments`: search,
  filter, ask the provider about an open one), refunds (`/admin/refunds`: record what was paid out,
  retry those the provider refused), commission, payment accounts, and reports that compare
  companies. Bookings and reports are the same pages operators have, in `src/pages/live/`.
- **With the backend, transport of every company:** departures, schedules, routes, buses, stations and
  agents (`/admin/trips`, `/schedules`, `/routes`, `/fleet`, `/stations`, `/agents`). They are the
  operators' pages. The admin chooses the company first (`ForCompany.tsx`); it stays in the address
  as `?company=` and in the links between these pages. Without one, departures show every company,
  and stations show the shared ones, which any company can put on its routes.
- **Overview with the backend:** totals for the whole platform, the last 30 days, and charts for
  income by month, bookings by day, routes, companies and payment methods.
- **Audit log** (`/admin/audit`): every change, newest first, filtered by action and day.

## Super admin dashboard

Sign in as `superadmin@example.com`. The super admin has the admin pages plus
`/super-admin/admins` (add an administrator, switch between admin and super admin, remove admin
rights), `/super-admin/roles` (what each role may do, from `src/constants/permissions.ts`) and the
platform settings (`/admin/settings`). With the backend these are the booking rules (time to pay, seat
hold, cancellation limit, refund steps, reminders) and security rules (locking accounts, how long
people stay signed in), and they apply at once. The demo has its own settings there, with message
templates, and its bookings still follow `src/config.ts`.

## Where things are

| Path | Contents |
|---|---|
| `src/config.ts` | Product name, fee, deadlines, support contacts and preview setting |
| `src/types/` | The shapes of trips, seats, bookings and users |
| `src/domain/` | Booking, search, date, validation and seat layout rules, without React |
| `src/api/` | What pages call. Pages import only from `index.js`, which picks the backend (`live.ts` and the `live*.ts` files) or the demo (`demo.js`: the mock API and sample trips) |
| `src/services/` | The typed backend client: Axios, sessions and error codes in `api.ts` and `errors.ts`, then one file per backend area |
| `src/i18n/` | English and French text (visitors download only the language they read), plus date, price and plural formatting |
| `src/store/` | Redux: who is signed in, and their contact details during checkout |
| `src/state/` | The language, and `useSession()`, which reads the store |
| `src/hooks.js` | Loading data, updating it quietly, and running actions |
| `src/components/` | Shared interface, including the bus plan and seat picker. `DashboardLayout.tsx` is the frame and menu of every dashboard. `common/` has stat cards, empty states and loading shapes; `modals/` has the confirm dialog |
| `src/pages/` | Pages. Public: home, search results, trip details (`/trips/:id`), seats, checkout, and in `Discover.tsx` routes, operators, about and contact. Dashboards: `passenger/`, `operator/`, `agency/` and `live/` (the operator dashboard, see above; agents share some of it), `agent/`, `admin/` and `superadmin/`. `Profile.tsx` is shared by all of them |
| `public/photos/` | Stock photos. Credits are below. |
| `src/styles.css` | Colors, fonts and bus styles |
| `test/`, `e2e/`, `e2e-live/` | Code tests, browser tests of the demo, and browser tests with a real backend |
| `deploy/` | An example server configuration |

## Languages

The site uses the traveler's saved choice, then their browser's language. If neither is English or
French, it uses `defaultLanguage` in `src/config.ts`. The button in the header changes the language
without reloading the page.

To add or change text:

1. Use the same key in `src/i18n/en.js` and `src/i18n/fr.js`. Keep `{values}` and `<tags>` the same.
   For text that depends on a number, use `one` and `other`.
2. Show it with `t('key')`, or `rich('key')` if it has tags. Both come from `useI18n()`.
3. Keep codes in state instead of finished sentences, so messages change when the language does.
4. Run `npm test`. It finds missing, unused or mismatched text, and most text that can't be
   translated. It can miss text in code that starts with a lowercase letter. The browser tests also
   look for complete English messages on French pages.

**A fluent French speaker must check `fr.js` before launch.** The browser controls how the travel date
field looks, so it may not match the site's language.

## Connect the backend

The backend is built one module at a time, so the frontend connects one service at a time.
[API_DOCS.md](API_DOCS.md) lists each service and whether it uses the backend or the demo.

For each service that is switched to the backend:

1. Call it through its file in `src/services/`. `api.ts` adds the access token, renews it with the
   refresh cookie when it expires and retries once, and `errors.ts` turns failures into an `ApiError`
   with the codes pages translate. Connection and server errors get no `code`, so pages can offer a
   retry. Add a message in both languages for any new code.
2. In `src/api/live.ts` or a `live*.ts` file it exports, write the page functions on top of it, returning the same shapes as the
   demo (`src/api/mock.js`, `agency.js`, `fleet.js`, `admin.js`). With a backend, `index.js` uses only
   these: the demo never answers for a missing one.
3. Update the table in API_DOCS.md.

**Keeping the demo out of the published site.** Put code that only one side needs behind `LIVE` from
`src/config.ts`, and the build removes the other side. A choice between two page files in `App.jsx` must
name `import.meta.env.VITE_API_BASE_URL` itself, or the unused file is still published.
`test/published-build.test.ts` builds the site with a backend address, and fails if demo code, sample
accounts or a function the backend version lacks are in it.

Trips must use the class and amenity codes from the language files.

The server must make the final decision on prices, seats, deadlines, permissions and booking status.
The checks in the browser are only there to help travelers.

## Tests

- **`npm test`** (Vitest, about 300 tests): booking rules, the mock API, the backend client, live updates
  and text. The component tests open the real app at an address with the demo's sample accounts,
  through `test/helpers/app.tsx`: account forms, search and filters, seats and checkout, payments
  and tickets, every dashboard, menus on phones, and what people see when something fails.
- **`npm run test:e2e`** (Playwright, in a real browser): whole journeys for each role, accessibility
  checks (axe) of the pages in both languages at 320 and 1280 px, tablet widths, updates between
  tabs, and the built site with the server headers of `deploy/nginx.conf`.

- **`npm run test:live`**: the published site with the real backend, as in the pilot: one address, the
  backend in production mode, cash only, the headers of `deploy/nginx.conf`. It follows a company's
  first day: an administrator adds it, its owner and agent accept their emails, passengers register,
  two people want one seat, the agent takes cash, the ticket works once at the door, a paid booking is
  refunded, and the day's sales match the cash.

The first two use the demo's data. Only `test:live` shows that the site and the backend agree, so run
it before each release and after a change in either project. It needs:

- the backend in `../Bus-ticket-backend` with its packages installed (`npm ci`), or its folder in
  `BACKEND_DIR`;
- MongoDB installed (or its program in `MONGOD_BINARY`). Without it, the test downloads one the first
  time, about 500 MB.

It starts its own empty database, mail server and backend on free ports, and removes them at the end.
It never reads the backend's `.env` or touches its database, and no email leaves the computer.

## Deploy

1. Set `VITE_API_BASE_URL` to the backend's public address, such as
   `https://api.example.com/api/v1`, then run `npm ci` and `npm run build`. The address is written
   into the files, so build again if it changes. **Without it you publish the demo.**
   Set these at the same time:

   | Setting | Meaning |
   |---|---|
   | `VITE_PAYMENT_METHODS` | Online payments to offer: any of `mtn,orange,card`. **Empty means cash at the agency only**, and the site then never mentions online payment. Only list what the backend accepts. |
   | `VITE_SUPPORT_PHONE`, `VITE_SUPPORT_EMAIL` | Contacts that someone answers. The email also switches on the "Report a problem" links. |
   | `VITE_LEGAL_APPROVED` | `true` once the texts in `src/i18n/legal.en.js` and `legal.fr.js` are approved. Until then a published site says they are not ready. |
   | `VITE_SITE_URL` | The site's address, such as `https://www.example.com`, for the preview that WhatsApp shows for a link. |
2. Serve `dist/` with any web server. [deploy/nginx.conf](deploy/nginx.conf) is a complete example.
   Whatever you use, it must:
   - answer page addresses with `index.html`, or reloading `/passenger/bookings` fails;
   - answer 404 for a missing file in `/assets/`. After a release, open tabs ask for old files, and
     the site then reloads itself once;
   - let browsers keep `/assets/` for a year, but always ask again for `index.html`;
   - use https (the camera needs it) and send the security headers. Put the backend's address in
     `connect-src`, once with `https://` and once with `wss://`.
3. Set up the backend for this site: its `FRONTEND_URL` and `CORS_ORIGINS` must be the site's address.
   Its sign-in cookie is `SameSite=strict` by default, so put both under one domain, such as
   `www.example.com` and `api.example.com`. On unrelated domains people are signed out on every
   reload, unless the backend sets `COOKIE_SAMESITE=none` with `COOKIE_SECURE=true`.
4. Check the live site: search, sign in, reload (you stay signed in), and open a dashboard. The
   browser's console must show no blocked files.

The site needs no secrets: everything named `VITE_*` can be read by anyone.

**Size.** The public pages and the way to checkout load at once. Dashboards, charts, the PDF maker
and the QR reader load when opened. `e2e/production.e2e.js` fails if the first load grows past
800 kB (before compression). It checks the demo's build; the published one is about as large, 720 kB.

## Photos

[Openverse](https://openverse.org) lists these photos as
[CC0](https://creativecommons.org/publicdomain/zero/1.0/), which allows free commercial use without
credit. The source sites block automated checks, so **open each link and confirm its license before
launch**. The photos set the scene and do not show the agencies'
real vehicles. Each trip has a `photo` address, so agencies' approved photos can replace them. Trips
without a photo show a bus icon.

| File | Source |
|---|---|
| `morning.webp` | [Aaron Burden, StockSnap](https://stocksnap.io/photo/rural-road-M9815WDXO0) |
| `afternoon.webp` | [rawpixel](https://www.rawpixel.com/image/3284874/free-photo-image-line-asphalt-bridge) |
| `evening.webp` | [Joshua Sortino, StockSnap](https://stocksnap.io/photo/road-pavement-HAM087SSHZ) |
| `night.webp` | [Josh Felise, StockSnap](https://stocksnap.io/photo/sunset-clouds-EYGUUTTZJM) |
| `coach-interior.webp` | [rawpixel](https://www.rawpixel.com/image/3302536/free-photo-image-travel-people-bus-apparel) |

## Before launch

Search the code for `TBD`. These values are placeholders, not approved policies. The privacy page
and terms are drafts that need approval, and the support contacts must be set (see [Deploy](#deploy)).
[docs/BACKEND_REQUESTS.md](docs/BACKEND_REQUESTS.md) lists what the site still needs from the backend.
