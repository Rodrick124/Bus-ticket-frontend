# TranspoHub: Product Requirements Document

| | |
|---|---|
| **Status** | Draft for review |
| **Version** | 0.2 |
| **Date** | 2026-12-16 (first draft 2026-12-01) |
| **Product owner** | TBD |
| **Launch deadline** | Fixed, date TBD |
| **Budget** | Limited, amount TBD |

**How to read this document**

- **Confirmed** decisions are listed below.
- Items marked **Proposed** need approval.
- Items marked **TBD** need an answer. [Section 5.4](#54-open-decisions) lists the decisions needed and when.
- Other requirements are draft scope and become final when this document is approved.

**Confirmed decisions**

- TranspoHub will launch as a real product, not just a demo.
- The MVP includes a backend with real accounts, shared seat availability and saved bookings.
- The frontend uses React, Vite, TypeScript and Tailwind CSS. The backend uses Node.js, Express and TypeScript, with MongoDB as the database.
- Success covers completed bookings, payment and seat accuracy, agency adoption, and product quality.
- The budget is limited and the deadline is fixed.

**Changed 2026-12-16: `Bus-ticket-Frontend.md` is now the frontend brief.** Where this document disagrees with it, the brief wins. The main changes:

- **Payment choice.** At checkout the passenger chooses to **pay now** online (MTN Mobile Money, Orange Money or card) or **pay at the agency** before the payment deadline. Only the backend marks a booking paid.
- **Five roles**, matching the backend: `passenger`, `operator` (a transport company, called "agency" before), `agent` (counter staff at a station), `admin` and `super_admin`. Each has its own dashboard. Super admins also manage admins.
- **Tickets.** A paid booking is a ticket with a QR code, which can be downloaded as a PDF and printed. Unpaid bookings still say "Reservation – payment due".
- **Seat holds.** Choosing seats holds them on the server for a short time, with a countdown. Seats are released if the hold expires.
- **Ticket checks.** Agents scan the QR code or type the reference to check a ticket and mark the passenger as boarded.
- **Operators apply online** and upload documents; admins approve, reject, suspend or reactivate them. Admins can still create an operator directly.
- **Real-time updates** (Socket.IO) for seats, bookings, payments, trips and notifications, with the API as the source of truth.

The sections below that mention "travelers", "agencies", "pay the agency only", "no QR scanning" or "no seat holds" are kept for history; read them with these changes applied.

## 1. Executive Summary

### 1.1 Problem Statement

Intercity bus travelers in Cameroon need a way to compare trips and secure a specific seat without queuing at an agency. TranspoHub's current app shows this experience, but its trips are sample data, and its accounts and bookings exist only in one browser, so it cannot reserve real seats.

The scale of the problem, including queue times and demand by route, is **TBD** and must be checked with travelers and agencies before launch.

### 1.2 Proposed Solution

Connect the existing web app to a shared booking service. Travelers can find dated trips, reserve specific seats and manage their reservations, then pay the agency in person. In the MVP, TranspoHub staff load the trips, give agencies their passenger lists and record the payments agencies report.

### 1.3 Success Criteria

Business targets are TBD because there is no usage data yet. Quality targets are proposed.

| # | KPI | How it is measured | MVP target |
|---|---|---|---|
| 1 | **Completed bookings** | Search sessions with at least one reservation ÷ all search sessions. A search session is an anonymous browser session with at least one valid search, ending after 30 minutes without activity. Also track the median time from first search to reservation. | Rate: TBD. Median time: TBD. Set both using pilot data. |
| 2 | **Seat accuracy** | Cases where two active bookings hold the same seat on the same trip, from a daily database check and agency incident reports. | **0** (proposed) |
| 3 | **Payment accuracy** | Payments reported by agencies that match TranspoHub's booking and amount in the daily reconciliation ÷ all payments reported. Online payment success will be measured from v1.1. | **100%** matched or corrected by the end of the next business day (proposed) |
| 4 | **Agency adoption** | Agencies with at least one bookable trip departing in the last 30 days, plus the number of routes and trips. | Agencies, routes and trips: TBD |
| 5 | **Product quality** | Release tests in [section 4.6](#46-testing-and-release-criteria). | 100% of critical tests pass. WCAG 2.2 AA. Lighthouse Accessibility score of at least 95 on each key page (proposed). |

## 2. User Experience & Functionality

### 2.1 User Personas

| Persona | Needs | MVP access |
|---|---|---|
| **Traveler** | Compare trips, choose seats, know the full price and how long the reservation lasts, and manage bookings. Often uses a phone (device mix to be confirmed). | Website. No account needed to search; a verified account is needed to reserve. |
| **TranspoHub staff** | Load trips, resolve booking problems, send passenger lists and record payments. | Protected command-line tools (proposed). No admin website. |
| **Agency counter staff** | Know who reserved each seat, what they owe and whether they have paid. | Passenger list from TranspoHub. No login in the MVP. |

### 2.2 Main User Flow

```mermaid
flowchart TD
    A[Search route, date and passengers] --> B[Compare available trips]
    B --> C[Choose seats]
    C --> D{Signed in and verified?}
    D -- No --> E[Sign in or register and verify email]
    E --> F[Enter contact details and review price]
    D -- Yes --> F
    F --> G{Seats still available?}
    G -- No --> C
    G -- Yes --> H[Reservation created: unpaid, with a deadline]
    H --> I{What happens next?}
    I -- Pays agency in time --> J[Staff record payment: paid]
    I -- Traveler cancels --> K[Cancelled and seats released]
    I -- Deadline passes --> L[Expired and seats released]
```

Choosing a seat does not hold it. Seats are held only once the reservation is created, and the app must say so before checkout.

**How seats are kept accurate (proposed, requires agency agreement):** for each trip, the agency gives TranspoHub a set of seats that it will not sell through any other channel. The database can prevent double bookings on TranspoHub, but it cannot stop an agency from selling the same seat at its counter.

### 2.3 Booking Rules

**Booking statuses**

| Status | Meaning | Holds seats? | Can change to |
|---|---|---|---|
| `reserved` | Created, not paid | Yes | `paid`, `cancelled`, `expired` |
| `paid` | Full payment reported by the agency and recorded by staff | Yes | `cancelled` (staff only), or `reserved` if staff reverse a payment recorded by mistake before the payment deadline |
| `cancelled` | Cancelled by the traveler, staff or agency | No | None |
| `expired` | Not paid by the deadline | No | None |

A trip counts as completed once its departure time has passed. This is worked out from the trip time and is not a booking status.

**Rules**

1. A booking covers 1–9 seats on one trip. The limit of 9 matches the current app.
2. The server calculates prices in whole XAF and saves them with the booking. Later price changes do not affect existing bookings.
3. The current app adds a 5% service fee, rounded to the nearest XAF. **Whether to charge it, who collects it and how it reaches TranspoHub are TBD.** The fee must be configurable and shown before the traveler reserves.
4. Every booking shows its payment deadline. How long travelers have to pay, and when booking closes before departure, are TBD and must be configurable. The payment deadline can never be after departure.
5. A payment counts only if the agency received it by the deadline. Agencies must report it before the passenger list is final. How long staff have to record it after the deadline is TBD. Seats must not be released while a reported payment is being checked.
6. Travelers can cancel unpaid bookings before departure. To cancel a paid booking, they contact support. Agencies handle refunds in the MVP, under a policy that is TBD.
7. All times are stored in UTC and shown in `Africa/Douala` time. Departures are stored as full dates and times, so trips that arrive the next day display correctly.

### 2.4 User Stories and Acceptance Criteria

Every story below is required for the MVP.

#### US-01: Find a trip

> As a traveler, I want to search by route, date and number of passengers so that I only see trips I can book.

- The search requires different departure and arrival cities, today's date or later, and 1–9 passengers.
- Results include only published trips on that date that are still open for booking and have enough seats.
- Each result shows the agency, departure and arrival dates and times, class, amenities, seats left and price per seat.
- Travelers can filter by price, class, agency and departure time, and sort by price, duration or departure time. Duration is compared in minutes.
- The route, date and passenger count stay the same after changing the search, reloading, or going back.
- Loading, no-result and error messages are different from each other. Errors include a way to retry.
- Popular routes link to a search and never to undated sample trips.

#### US-02: Choose seats

> As a traveler, I want to see which seats are available so that my group can choose where to sit.

- The seat map matches that trip's layout and shows which seats TranspoHub can sell.
- Travelers must choose exactly one seat per passenger and cannot select unavailable seats.
- Availability refreshes when the page opens and is checked again by the server when the traveler reserves.
- Seats can be selected by keyboard. Each seat's number and status are available to screen readers and are not shown by color alone.

#### US-03: Create and use an account

> As a traveler, I want a secure account so that I can manage my bookings on any device.

- Travelers can register, verify their email, sign in, sign out and reset their password.
- A verified email is required to reserve. After signing in or verifying in the same browser, the traveler returns to their checkout, and the app checks that the seats are still available.
- Verification and reset links work once and expire. Proposed limits are 24 hours for verification and 30 minutes for reset.
- Sign-in, registration and reset messages do not reveal whether an email is registered.
- Signing out ends the session on the server. Resetting a password ends all of that user's sessions.
- Accounts and bookings saved in the demo are not imported, because they cannot be trusted. Travelers must register again.

#### US-04: Reserve seats

> As a traveler, I want to reserve my seats and see what I owe so that I can pay the agency before the deadline.

- Checkout collects the lead passenger's name, phone number and email, and the server validates them.
- Whether agencies need every passenger's name is TBD. If required, checkout must collect one name per seat before launch.
- Checkout does not ask for an ID number, emergency contact or card details. It explains how and where to pay the agency.
- The traveler sees the subtotal, any fee, the total and the payment deadline before reserving.
- Either all selected seats are reserved or none are. If a seat has been taken, the app identifies it, keeps the contact details and lets the traveler choose again.
- If a price or fee changes during checkout, the traveler must accept the new total before the reservation is created.
- Double-clicking or retrying the same request creates only one booking.
- The confirmation appears only after the server saves the booking. It shows a unique reference, the trip, seats, total, unpaid status, payment deadline and agency instructions.

#### US-05: Use a reservation reference

> As a traveler, I want to open my reservation on my phone so that the agency can find it.

- The confirmation and dashboard show a reservation reference and a QR code containing only that reference, with no personal details.
- Before payment, the page says **"Reservation – payment due"** and never calls it a ticket or boarding pass.
- The traveler can open the booking from any device after signing in. They cannot open another traveler's booking.
- Agency staff find the booking on their passenger list using its reference. A QR code alone never proves payment or the right to board.
- Cancelled and expired bookings are clearly labeled and do not show an active QR code.
- Download PDF and Share are hidden until they work. The current text-file download is removed or clearly labeled as a reservation, not a ticket.

#### US-06: Manage bookings

> As a traveler, I want to see and cancel my bookings so that I can manage my travel plans.

- The dashboard shows only the signed-in traveler's bookings, with trip, seats, total, status and payment deadline where relevant.
- Upcoming, past, cancelled and expired bookings are easy to tell apart.
- Cancelling requires confirmation. The booking and its seats are updated together, so the seats become available again.
- The payments page shows amounts due and payments recorded by staff. It never suggests that TranspoHub took the payment.
- Travelers can update their name and phone number. Changing an email address is outside the MVP.

#### US-07: Receive booking updates and get help

> As a traveler, I want to know when my booking changes and how to get help so that I don't travel with outdated information.

- The system queues an email when a booking is created, paid, cancelled or expired, or when its trip is changed or cancelled.
- A failed email does not undo the booking. The system retries it, and staff can see emails that still fail. The dashboard always shows the latest status.
- The contact form either sends the message to a monitored support channel and confirms receipt, or is replaced with working contact details.
- The app does not promise SMS alerts or live bus tracking.

#### US-08: Run daily operations

> As a TranspoHub staff member, I want to manage trips and bookings so that travelers and agencies have accurate information.

- Staff can validate and import trips from a file, preview the changes, and publish or unpublish trips. One invalid row stops the whole import. Importing the same trip again using its external ID does not create a duplicate.
- Each trip includes the agency, route, departure and arrival, vehicle or layout, class, amenities, price and seats assigned to TranspoHub.
- Changes to seats or layouts cannot remove booked seats. Significant changes to trips with active bookings, such as the departure time, trigger an email to those travelers.
- Cancelling a trip cancels its active bookings, notifies travelers and lists paid bookings for agency refunds.
- Staff can look up, cancel and correct bookings, record and reverse payments, and find emails that failed. Corrections must follow the booking rules, and staff cannot restore expired or cancelled bookings.
- Every staff change records who made it, when, why, and the values before and after.
- Only authorized staff can use these tools, and each person has their own login.

#### US-09: Share passenger lists and reconcile payments

> As agency counter staff, I want an up-to-date passenger list so that I can collect payment and check who can board.

- Staff can create a passenger list for one trip. It shows the time it was created, booking references, seats, lead passengers, contact numbers, statuses and amounts due or paid. It includes every passenger's name if the agency requires it.
- Each list contains only that agency's passengers and is shared through an approved private channel (**TBD**).
- Booking closes before the final list is created. The agency confirms receipt and uses only the latest list. Any later change requires a new list.
- Staff record an agency payment using its booking reference, amount, time received, agency receipt reference and the name of the staff member recording it.
- Each agency receipt is recorded only once per booking, and the amount must equal the amount due. Partial payments, overpayments and late payments go to staff for review and do not mark the booking as paid.
- A daily report lists payments that don't match, so staff and the agency can correct them.

#### US-11: Run the agency counter (added December 2026)

> As agency staff, I want a dashboard so that I can manage my passengers without waiting for TranspoHub.

- Agency accounts see only their own agency's trips and bookings.
- Staff can record payments (rules as in US-09), reserve for counter and phone customers, and print and check off passenger lists.
- Before departure, staff can cancel a booking or move it to a free seat on the same trip. Cancelling a paid booking needs a reason and flags a refund.
- Other changes need staff to phone the passenger first and record the call and reason. A move to another trip keeps the same route and price. Seats are never double-booked, and cancelled or expired bookings are not restored.
- Agencies manage buses, drivers and repeating timetables, and set their own routes and prices. A trip has one or two drivers. A bus or driver cannot be on two trips at once.
- If a replacement bus lacks a booked seat, staff assign a new one (this replaces the US-08 rule that layout changes cannot remove booked seats).
- After an agency cancels a trip, each passenger chooses another trip on the route at no extra cost, or a refund. This is the one case where a traveler changes an existing booking.
- Agencies see fares paid and due (without the service fee), the most booked routes and departure times, and cancelled and expired bookings, by travel day, week or month.

#### US-12: Administer TranspoHub (added December 2026)

> As a TranspoHub admin, I want a dashboard so that I can manage agencies, accounts and problems.

- There is one admin role. Every change is logged with the admin's name.
- Admins add an agency, checked offline, with its first staff login. New logins set their own password.
- Suspending an agency needs a reason and stops new sales only. It still serves passengers already booked.
- Admins add staff and admin logins and block accounts. They cannot block themselves.
- Admins can cancel, move and record payments on any booking, always with a reason, following the agency rules.
- Reversing a payment recorded by mistake cancels the booking and keeps the payment record. If money was received, a refund is due.
- A late payment makes a new paid booking if the trip has room, otherwise flags a refund. The expired booking is never reopened.
- Admins mark a refund as paid with a receipt number.
- The service fee is owed once a booking is paid, in the month of payment, and removed if refunded. Admins mark it received with a receipt number.
- Admins see fares, bookings, routes, times and agencies across the platform.
- **Open:** the data model, API endpoints and sections that still describe staff-only tools need updating for the agency role.

#### US-10: See accurate information

> As a traveler, I want accurate product information so that I know what TranspoHub offers before I book.

- Before launch, remove or replace these claims:
  - **Payments:** card, PayPal and digital wallet payments, and secure online transactions.
  - **Features:** SMS delay alerts, live bus status, loyalty points, and Google or Facebook sign-in. Mention the agency dashboard only once it works with the real service.
  - **Other claims:** "50,000+ travelers," the "4.9/5" trust score, bus partnerships and rail travel, unless there is evidence for them.
- The Help page, FAQ, booking pages and emails describe the same payment, cancellation and boarding rules.
- Real agencies' names, logos, prices and vehicle details appear only with their permission. All sample trips are removed from the live site.
- The product uses one name. The current app uses both "TranspoHub" and "TransportHub," so the final name is TBD.
- Each supported language is used consistently. The current app mixes English and French. Whether to launch in English, French or both is TBD.
- Support contact details, privacy information and terms are real, approved and easy to find.

### 2.5 Non-Goals for the MVP

(Changed 2026-12-16: online payment with MTN Mobile Money, Orange Money and cards, temporary seat holds, and QR ticket checks by agents are now in scope. An operator dashboard, an agent dashboard, an admin dashboard and a super admin area are in scope too.)

- PayPal.
- Automatic payments to operators.
- Live connections to operators' own ticketing systems.
- Changing the trip or seats on an existing booking. Passengers can cancel an unpaid booking and make a new one, if seats are available.
- Guest booking, social sign-in, loyalty points, WhatsApp notifications, live bus tracking, and route maps.
- Native mobile apps, offline booking, rail travel, round trips and connecting trips.
- AI features.

## 3. AI System Requirements

**Not applicable.** The MVP has no AI features, so it needs no AI tools or evaluation.

## 4. Technical Specifications

### 4.1 Current State

The existing app is a prototype to build on. It is not ready for production.

| Area | Today | Needed for the MVP |
|---|---|---|
| **Frontend** | (Updated 2026-12-16) React 19, Vite 8, Tailwind CSS 4 and React Router 8, in JavaScript, with search, seat, checkout and dashboard pages and a browser-only demo API | Move step by step to TypeScript, Redux Toolkit, React Hook Form + Zod, Axios, Sonner, Recharts, Socket.IO and date-fns, as `Bus-ticket-Frontend.md` requires. Connect each feature to the `/api/v1` backend as its module is built. |
| **Trips** | 10 undated sample trips in a JSON file | Dated trips supplied by agencies and stored in MongoDB |
| **Accounts** | Stored in the browser. Passwords are hashed, but this does not provide real security. | Server-side accounts and sessions |
| **Bookings and seats** | Stored in one browser and not shared between users. Guests can book. | Shared bookings with database-enforced seat rules. A verified account is required to book. |
| **Payments** | Card fields and payment options are shown, but no payment is taken | Remove online payment options and show how to pay the agency |
| **Reservation** | The QR code contains booking and passenger details, and the page calls it a boarding pass even when unpaid | A QR code containing only the reference, with accurate labels |
| **Testing** | No automated test suite in the project. The production Vite build and browser flows have not been verified. | Automated tests and a verified build |

### 4.2 Architecture Overview

```mermaid
flowchart LR
    T[Traveler browser<br/>React app] -->|HTTPS| API[Node.js + Express API]
    API --> DB[(MongoDB<br/>replica set)]
    S[Staff tools] -->|HTTPS, staff login| API
    W[Background worker] --> DB
    W --> M[Email provider: TBD]
    S --> L[Passenger lists]
    L -->|Approved private channel| G[Agency]
    G -->|Payment reports| S
```

- **Frontend:** displays data and checks input for convenience. It never decides prices, seat availability, permissions or booking status.
- **API:** a single Express application that applies all business rules. One application is simpler and cheaper to run than several services.
- **Worker:** expires unpaid bookings and sends queued emails. It uses the same codebase as the API and can safely retry jobs.
- **Staff tools:** use protected API endpoints and never connect directly to the production database.
- **Hosting:** TBD. It must support HTTPS, a continuously running worker, private settings, backups and MongoDB transactions. Serving the website and API from the same site is proposed because it simplifies secure sessions.

### 4.3 Data Model and Seat Reservations

The collection names below are proposed.

| Collection | Main contents | Important rules |
|---|---|---|
| `users` | Email, password hash, name, phone, role, verification status | Unique normalized email. Roles: traveler or staff. |
| `sessions` | Hashed session token, user, expiry | Can be ended by the server |
| `authTokens` | Hashed verification or reset token, purpose, expiry, time used | Each token works once |
| `agencies` | Name, contact details, payment instructions, status | Permission to list the agency is recorded |
| `trips` | Agency, external ID, route, departure and arrival, layout, seats assigned to TranspoHub, price, status | Unique agency and external ID pair. Index on route and departure. |
| `bookings` | Reference, user, saved trip details, seats, contact details, price, status, payment deadline, idempotency key and request hash | Unique reference. Unique user and idempotency key pair. |
| `seatReservations` | Trip, seat and booking | **Unique index on `tripId` + `seatId`.** Only active bookings have records here. |
| `payments` | Booking, amount, agency receipt, time received, staff member, status | No duplicate receipts for a booking. Corrections are recorded as reversals, and payment records are never deleted. |
| `auditEvents` | Staff member, action, reason, values before and after, time | New records can be added, but the app cannot edit or delete them |
| `outbox` | Message to send, attempts, status | Saved in the same transaction as the related change. Each message has a unique key. |
| `analyticsEvents` | Event name, anonymous session ID, time, limited trip details | No contact details, passwords or full IP addresses |

**Creating a reservation**

1. Check the session, email verification, trip, seats, contact details and payment deadline. Calculate the price on the server.
2. If the same user sends the same idempotency key and request again, return the existing booking. If the request is different, reject it.
3. In one MongoDB transaction:
   - Check that the trip is still open, and update its version number. Trip changes update the same version number, so a conflicting change causes a retry.
   - Create the booking, one `seatReservations` record per seat, and the email in `outbox`.
4. If any seat is already taken, the unique index rejects it and the whole transaction is undone. The API returns `409 Conflict`. Temporary transaction errors are retried a limited number of times using the same key.

MongoDB must run as a replica set, including during development, because this process needs multi-document transactions. The required unique indexes must exist before the API accepts bookings.

**Changing a booking's status:** every payment, reversal, cancellation and expiry uses a transaction that first checks the current status. If two changes conflict, only one can succeed. When a booking is cancelled or expires, its status changes and its seats are released in the same transaction. Payment changes, payment records and emails are also saved in the same transaction as the related booking change.

**Expiring bookings:** the worker checks for overdue bookings at least once a minute (proposed). After the payment deadline and the agreed recording period, it expires unpaid bookings unless a reported payment is under review. Seats become available only after this finishes. MongoDB's automatic deletion (TTL) must not be used to release seats, because it would not update the booking and does not run at an exact time.

### 4.4 Integration Points

#### API

(Updated 2026-12-16) The backend in `Bus-ticket-backend` now defines the API, under `/api/v1`. Its auth uses a short-lived access token plus a refresh token in an `HttpOnly` cookie. `API_DOCS.md` in the frontend lists which endpoints exist and which features still use the demo. The table below was the first proposal and is kept for reference.

Paths are proposed and start with `/api/v1`.

| Method and path | Purpose | Access |
|---|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/logout` | Create an account, sign in and sign out | Public; logout requires a session |
| `POST /auth/verify-email`, `/auth/resend-verification` | Verify an email address | Public |
| `POST /auth/forgot-password`, `/auth/reset-password` | Reset a password | Public |
| `GET /auth/csrf` | Get a CSRF token | Public |
| `GET /me`, `PATCH /me` | View or update a profile | Signed-in traveler |
| `GET /locations` | List the cities available for search | Public |
| `GET /trips?from=&to=&date=&passengers=` | Search trips | Public |
| `GET /trips/:id`, `GET /trips/:id/seats` | View a trip or its seats | Public |
| `POST /bookings` | Reserve seats. Requires an `Idempotency-Key` header. | Verified traveler |
| `GET /bookings`, `GET /bookings/:reference` | View bookings | Owner |
| `POST /bookings/:reference/cancel` | Cancel an unpaid booking | Owner |
| `POST /contact` | Send a support message, if the contact form is kept | Public |
| `POST /events` | Record a permitted analytics event | Public |
| `POST /staff/trips/import` | Preview or import trips | Staff |
| `PATCH /staff/trips/:id`, `POST /staff/trips/:id/cancel` | Update, publish or cancel a trip | Staff |
| `GET /staff/trips/:id/manifest` | Create a passenger list | Staff |
| `GET /staff/bookings/:reference` | Look up a booking | Staff |
| `POST /staff/bookings/:reference/cancel` | Cancel a booking | Staff |
| `POST /staff/bookings/:reference/payments` | Record or submit a payment for review. Requires an `Idempotency-Key` header. | Staff |
| `POST /staff/payments/:id/resolve`, `POST /staff/payments/:id/reverse` | Resolve or reverse a payment | Staff |
| `GET /staff/reconciliation?date=` | Compare agency and TranspoHub payment records | Staff |
| `GET /staff/outbox?status=failed`, `POST /staff/outbox/:id/retry` | Find and retry failed emails | Staff |

- Errors use one JSON format with a code, a safe message, any field errors and a request ID.
- Lists are paginated and have a maximum page size.
- The API never returns password hashes, session tokens or other travelers' details.
- Staff create the first staff account through a controlled setup process. Public registration cannot create staff accounts.

#### Other services

| Service | MVP use | Decision |
|---|---|---|
| **MongoDB** | Main database. Transactions and tested backups are required. | Host: TBD |
| **Email** | Account and booking messages. Must support delivery status and a verified sending domain. | Provider: TBD |
| **Agencies** | Files for trips, passenger lists and payment reports | File formats, schedule and private channel: TBD |
| **Monitoring** | Errors, uptime and alerts | Provider: TBD |
| **MTN Mobile Money and Orange Money** | Not used until v1.1 | Direct connection or payment provider: TBD |

### 4.5 Security, Privacy and Operational Requirements

**Security**

- Passwords are 12–128 characters long (proposed) and hashed with Argon2id using settings tested on the production server. They are never logged.
- Sessions use random tokens in `HttpOnly`, `Secure` and `SameSite=Lax` cookies. The session ID changes at sign-in, and nothing used to sign in is stored in `localStorage`. Session lengths are TBD.
- Actions that change data are protected against CSRF, including sign-in and registration. If the API is on a different origin, it accepts requests only from approved origins.
- The server checks permissions on every request and checks ownership on every traveler booking request.
- All input is validated against a defined schema. Database queries must prevent MongoDB operator injection. Spreadsheet exports must prevent formula injection.
- Rate limits protect sign-in, registration, password reset, verification, contact, analytics and booking requests. The limits are TBD and will be set during security testing.
- Limits on unpaid bookings per user and route are TBD. They must be in place before launch to reduce seat hoarding.
- Staff accounts use multi-factor authentication, and staff sessions are short.
- Private settings stay out of source control and the frontend. Vite includes any `VITE_*` value in the public website, so these must never contain private information.
- Before release, there must be no known critical or high-severity vulnerabilities that attackers could exploit in the product, and no unresolved malware warnings in the release environment.

**Privacy**

- Collect only the information needed to make a booking, provide support and operate trips. Do not collect ID numbers, emergency contacts or card details in the MVP.
- Get qualified legal advice before launch on Cameroon's privacy, consumer, e-commerce and transport rules. The privacy review must cover Law No. 2024/017 on personal data protection and any related rules, including data stored in other countries. **This document is not legal advice.**
- Publish an approved privacy notice and terms. Retention periods, consent requirements, and the process for access, correction and deletion requests are TBD.
- Agency agreements must cover how passenger lists are used, protected, shared and deleted.
- Encrypt data in transit and at rest, including backups. Logs must not contain passwords, tokens, full contact details or request bodies.
- Analytics use the minimum data needed, follow the approved consent rules, and do not include personal details.

**Performance and reliability (proposed)**

| Area | Requirement |
|---|---|
| **API speed** | 95% of search and seat requests finish within 500 ms, and 95% of reservation requests within 1 second. Measure at the API with 50 simultaneous users, 10,000 trips and 100,000 bookings, for at least 10 minutes. Excluding expected seat conflicts, fewer than 1% of requests fail. |
| **Page speed** | Largest Contentful Paint is 2.5 seconds or less, Interaction to Next Paint is 200 ms or less, and Cumulative Layout Shift is 0.1 or less. Measure all three for the 75th percentile of real mobile visits. Before launch, run mobile lab tests on every key page. |
| **Devices** | The booking flow works from 320 px wide, and on the latest two major versions of Chrome, Edge, Firefox and Safari. |
| **Availability** | 99.5% each month, excluding planned maintenance. Confirm that the budget can support this. |
| **Backups** | Back up at least every 24 hours, so no more than 24 hours of data can be lost. Restore service within 4 hours, and test this before launch. After any restore, pause bookings until records are checked against agency lists. The budget and agencies must accept this data-loss limit, or more frequent backups are required. |
| **Monitoring** | Alert staff if the API or worker stops, errors increase, bookings expire late, emails fail, or a seat conflict is found. Alert limits and the person responsible are TBD. |

**Measuring success**

- The website sends `search_submitted`, `trip_selected`, `seats_selected` and `checkout_started`. The server records `booking_created`, `booking_cancelled`, `booking_expired` and `payment_recorded`.
- The website sends its anonymous session ID with the reservation request, so `booking_created` can be matched to the search. Retried requests count once.
- Booking, payment and agency totals come from the main database, not from browser analytics.
- If travelers decline analytics, the conversion report must state that their visits are missing and show its coverage if known.

### 4.6 Testing and Release Criteria

| Area | Required test |
|---|---|
| **Critical flows** | Automated browser tests cover searching, registering, verifying an email, reserving, viewing and cancelling a booking, signing out, and resetting a password. |
| **Booking rules** | Automated tests cover prices, rounding, time zones, deadlines and every allowed or blocked status change. |
| **Seat conflicts** | Run 100 rounds with 50 simultaneous requests for the same seat, using different verified test accounts. Each round must create exactly one booking. Also test groups with overlapping seats; no partial bookings are allowed. Use a MongoDB replica set and test limits that do not block these requests. |
| **Retries and timing** | Repeating a request with the same key creates one booking. Payment, reversal, cancellation, expiry and trip changes at the same time never leave conflicting records. |
| **Permissions** | Travelers cannot access other travelers' bookings or staff functions. |
| **Operations** | Staff and at least one agency complete a full practice run: import, reservation, passenger list, payment, reconciliation, trip change, cancellation and refund list. |
| **Failures** | Tests cover lost connections, worker restarts, email failures, and restoring a backup. A lost connection never shows a reservation as successful or creates a duplicate. |
| **Accessibility** | Automated checks find no critical or serious problems. The booking flow is also tested manually with a keyboard and screen reader. |
| **Performance and security** | The targets in section 4.5 are met, and the security review has no unresolved critical or high-severity findings. |
| **Content** | Every item in US-10 is checked in each supported language. |
| **Build** | A trusted, clean environment installs the locked dependencies and successfully runs `npm ci` and `npm run build`. Frontend and backend tests run before each release. |

**The MVP can launch when:**

1. Every user story in section 2.4 is accepted.
2. Every test above passes.
3. Every launch decision in section 5.4 is resolved.
4. At least one agency has signed an agreement covering its trips, seats, payments, refunds and passenger data. The launch target may be higher.
5. Staff know how to handle support, seat disputes, payment differences, trip changes, outages and data incidents, and each process has an owner.
6. The team has tested how to undo a release without losing bookings.

## 5. Risks & Roadmap

### 5.1 Phased Rollout

No dates are set until the deadline, team capacity and budget are known. Each phase starts only when the previous one meets its exit criteria.

| Phase | Scope | Exit criteria |
|---|---|---|
| **0. Prepare** | Confirm the problem with travelers and agencies. Resolve the decisions needed before development. Verify the build environment. Agree on agency processes and the API. | Key decisions approved, at least one agency willing to pilot, and a verified frontend build |
| **1. MVP build** | Build in this order: accounts and trip data, search and seats, reservations and expiry, traveler dashboard and emails, staff tools, then launch content and testing. | All MVP launch requirements met |
| **2. MVP pilot** | Launch on a small number of agreed routes. Reconcile every trip and collect KPI data. | Pilot length and success targets: TBD. No unresolved seat conflicts, and all payment differences resolved. |
| **v1.1** | Add MTN Mobile Money and Orange Money, including payment confirmation, refunds and reconciliation. Choose other improvements based on pilot results. | Payment agreements approved, and payment security and failure tests passed. Payment success target: TBD. |
| **v2.0** | Add agency accounts for managing trips, bookings and reports. Consider digital ticket checks, agency system connections, and card or PayPal payments. | Scope and targets: TBD, based on agency and traveler demand |

**If the deadline is at risk:** launch with fewer routes or agencies, or delay optional visual improvements. Do not cut seat accuracy, security, privacy, payment reconciliation, accurate information or release testing. If these cannot be completed in time, the product owner must change the deadline or postpone the launch.

### 5.2 Dependencies

- Agencies supply accurate trips, set aside seats for TranspoHub, use the latest passenger lists and report payments on time.
- TranspoHub has staff available to manage trips, passenger lists, payments and traveler support.
- Hosting, MongoDB and email services fit the approved budget.
- Legal review and agency agreements are complete before launch.

### 5.3 Risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Agency sells a seat assigned to TranspoHub** | Two travelers have the same seat | Written seat agreements, final passenger lists, incident tracking, and pausing affected trips |
| **Unpaid bookings block seats** | Agencies lose sales | Payment deadlines, booking limits, automatic expiry, and tracking unpaid bookings |
| **Agency reports a payment late** | A paid booking could expire | Agreed reporting deadlines, time for staff to record payments, payment reviews, and daily reconciliation |
| **Passenger list is out of date** | Travelers could be wrongly refused or allowed to board | Booking closes before the final list. Lists show when they were created, and agencies confirm receipt. |
| **Manual work grows too quickly** | Delays and mistakes | Start with a few routes, track time spent per trip, and limit growth to staff capacity. Use this data to prioritize the agency dashboard. |
| **Too few agencies or trips** | Travelers cannot find useful trips | Confirm demand first, focus on a few routes, and meet a minimum number of trips before launch |
| **Scope does not fit the deadline or budget** | Rushed or incomplete launch | Estimate the work after Phase 0, follow the build order, and use the scope rules in section 5.1 |
| **Booking records conflict or are lost** | Incorrect seats or payments | Transactions, unique indexes, timing tests, backups, restore tests, and reconciliation |
| **Personal data is exposed** | Harm to travelers, legal problems and lost trust | Collect less data, restrict access, share passenger lists securely, perform security reviews, and prepare for incidents |
| **Emails are delayed or fail** | Travelers miss updates or cannot verify their accounts | Verified sending domain, retries, alerts, clear dashboard statuses, and staff support |
| **Frontend build is not yet verified** | Release could be delayed or unsafe | Antivirus software currently blocks the esbuild program that Vite needs on the development computer. Investigate before releasing from any environment, do not bypass the warning, and use a trusted, clean build environment. |
| **Mobile money approval or integration is delayed** | v1.1 could be delayed | Start provider discussions early, and keep paying at the agency as an option |

### 5.4 Open Decisions

Owners are TBD and should be assigned when this draft is reviewed.

| # | Decision | Needed before |
|---|---|---|
| 1 | What are the launch date, budget, team capacity and product owner? | Development |
| 2 | Which agencies and routes will be in the pilot, and how many trips are needed to launch? | Development for the pilot agency; launch for final numbers |
| 3 | Will agencies set aside seats for TranspoHub and stop selling them elsewhere? Without this or a reliable live connection, TranspoHub cannot promise specific seats. | Development |
| 4 | How long do travelers have to pay, when does booking close, when must agencies report payments, and how long do staff have to record them? | Development |
| 5 | Will there be a service fee? If so, how much is it, who collects it, how does TranspoHub receive it, and can it be refunded? | Development |
| 6 | Do agencies need every passenger's name, or any other information to let them board? | Development |
| 7 | Are the proposed verified accounts, one-application backend and command-line staff tools approved? | Development |
| 8 | Which hosting, MongoDB, email and monitoring services will be used, and where will data be stored? | Development for hosting, MongoDB and email; launch for monitoring |
| 9 | What file formats, schedules and private channels will agencies and TranspoHub use? | Development for file formats; launch for schedules and channels |
| 10 | What are the cancellation, no-show and refund policies, including when an agency cancels a trip? | Development |
| 11 | What are the booking limits, request limits and session lengths? | Launch |
| 12 | How long will data be kept, what consent is needed, and how will travelers' data requests be handled? | Development for data design; launch for legal approval |
| 13 | What is the final product name, and will it launch in English, French or both? | Content and interface development |
| 14 | What are the targets for booking rate, booking time, agencies, routes, trips and pilot length? | Launch for agency, route, trip and pilot targets; end of pilot for booking targets |
| 15 | Are the proposed quality, performance, availability and recovery targets approved? | Development |
| 16 | Who will handle support, daily operations and alerts, and during which hours? | Launch |
| 17 | Which payment provider handles MTN Mobile Money, Orange Money and cards (a direct connection or an aggregator; a push to the phone or a redirect)? How long are seats held while a passenger checks out? | Development of online payment and seat holds |
