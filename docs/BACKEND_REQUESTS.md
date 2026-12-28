# Backend requests

What the site still needs from the backend (`Bus-ticket-backend`), checked against its code on
2026-12-28. All paths are under `/api/v1` and use the usual `{ success, message, data, meta }` answer.
The site is connected to each item once it exists.

| # | Request | When | State |
|---|---|---|---|
| D1 | Limit on unpaid bookings | **Before the pilot** | To build |
| D2 | Platform settings | Before the pilot | **Done**, except message texts |
| D3 | Messages in French | **Before the pilot** | To build |
| D4 | Starting price and number of companies per route | Full brief | To build |
| D5 | Notifications for staff | Full brief | To build |
| D6 | Activity per agent | Full brief | To build |
| D7 | Admin adds a company | Full brief | To build |

---

## D1. Limit on unpaid bookings

**Why.** Passengers pay at the counter, so the payment window must be hours, not the default 15
minutes. Nothing limits how many unpaid bookings one account can have, so one person could block whole
buses for free. **Keep the payment window short until this exists.**

**Rule.** A passenger can have at most `maxUnpaidBookings` bookings with status `pending` and a deadline
still ahead, and at most `maxUnpaidSeats` seats in them together. Staff who book at the counter are not
limited.

- Settings: add both to the `bookings` section of `/settings`, with limits `[1, 10]` and `[1, 30]`.
  Suggested defaults: 3 bookings and 10 seats.
- Check it in `POST /bookings`, **inside the same transaction** that creates the booking. Counting
  before it is not enough: two requests at once would both pass. Writing to the user document in the
  transaction makes them conflict.
- Check it in `POST /trips/:id/seat-locks` too, so the passenger learns it before filling in the form.
- Repeating a request with the same `Idempotency-Key` must still return the first booking.

**Answer when over the limit:** `409`

```json
{
  "success": false,
  "message": "You already have 3 unpaid bookings. Pay or cancel one first",
  "errors": [{ "code": "UNPAID_LIMIT", "message": "3 of 3 unpaid bookings" }]
}
```

**Tests**
- The limit is refused, and works again after paying, cancelling or expiring.
- 5 simultaneous bookings on different trips with a limit of 3: exactly 3 succeed.
- An agent of the company is not limited.

---

## D2. Platform settings

Done: `GET /settings`, `PUT /settings/bookings` and `PUT /settings/security`, already connected.

**Still missing from the brief (§11.7):** editing the message texts. It is easier after D3, because
each text then has two languages. It is not needed for the pilot.

---

## D3. Messages in French

**Why.** The site is in French and English, but every email, text message, notification and PDF ticket
is in English. Most pilot passengers will read French.

**Saved language**
- `User.language`: `"fr" | "en"`, default `"fr"`. Return it in `GET /auth/me` and `GET /users/me`.
- Accept `language` in `POST /auth/register` and `PATCH /users/me`.
- Guests at the counter: accept an optional `language` in `POST /bookings`, saved on the booking.
  Default `"fr"`.

**Use it in**
- `integrations/email/templates.ts`: all emails, including `<html lang>`.
- `notificationEvents.ts`: title, body and text message. Cities, dates, amounts and the words for seats
  follow the language. `sms()` already removes accents, which keeps messages cheap.
- `ticketPdf.ts`: labels and dates.
- `GET /notifications`: the text is saved when it is sent, so old ones keep their language.

**Also.** Emails and notifications call the product "Bus Ticket" (such as "Welcome to Bus Ticket"). The
site is called TranspoHub. Take the name from one setting, for example `PRODUCT_NAME`.

**Tests**
- Each email and each notification type exists in both languages, with no empty text.
- A passenger with `fr` gets a French reminder, and a guest booking uses the booking's language.
- After `PATCH /users/me { "language": "en" }`, the next message is in English.

---

## D4. Starting price and number of companies per route

**Why.** The brief (§5.1) shows popular routes with "from 6,000 XAF" and the number of companies.
`GET /routes` returns one record per company and no price.

**New endpoint:** `GET /routes/popular?limit=6` (public, `limit` 1 to 24)

```json
{
  "data": [
    { "from": "Douala", "to": "Yaoundé", "operatorCount": 3, "lowestFare": 6000, "currency": "XAF", "nextDeparture": "2026-12-29T07:00:00.000Z" }
  ]
}
```

- Group by city pair. Count only approved companies with a trip on sale in the next 7 days.
- Order by bookings in the last 30 days, then by number of trips.
- Keep the result in memory for 5 minutes. The home page asks for it on every visit.

**Tests:** suspended companies and trips no longer on sale do not count. Two companies on one route give
one line with `operatorCount: 2` and the lower price.

---

## D5. Notifications for staff

**Why.** The brief (§9, §11) asks for notifications for companies and administrators. Today's types are
all about a passenger's own booking.

| New type | Sent to | When |
|---|---|---|
| `operator_new_booking` | The company's operator accounts | A passenger books online |
| `operator_booking_cancelled` | The company's operator accounts | A passenger cancels a paid booking |
| `operator_refund_due` | The company's operator accounts | A cash or manual refund waits for payout |
| `operator_status_changed` | The company's owner | Approved, rejected, suspended or reactivated |
| `admin_application` | Administrators | A company applies |
| `admin_payment_account` | Administrators | A merchant account waits for review |
| `admin_settlement` | Administrators | A company records a commission payment |

- The same `/notifications` endpoints and the `notification:new` event. `data` holds the ID to open:
  `bookingId`, `refundId`, `operatorId`, `paymentAccountId` or `settlementId`.
- `GET /notifications/preferences` returns only the types that fit the caller's role.
- Defaults: in the app for all; also by email for `operator_status_changed`, `admin_application` and
  `admin_payment_account`; never by text message.
- `operator_new_booking` can be frequent, so do not send it by email by default.

**Tests:** a company never receives another company's notifications. An agent receives none of these.
Passenger types do not show in an administrator's preferences.

---

## D6. Activity per agent

**Why.** The brief (§9.7) asks for each agent's activity. `GET /agent/dashboard` shows agents only their
own numbers.

**New endpoint:** `GET /reports/agents?dateFrom=2026-12-01&dateTo=2026-12-31`
(`analytics:read`; administrators can add `operator`)

```json
{
  "data": {
    "rows": [
      {
        "agentId": "…", "fullName": "…", "stationName": "Akwa",
        "bookings": 42, "seats": 57, "cashCollected": 342000, "cashRefunded": 6000,
        "ticketsChecked": 118, "lastActiveAt": "2026-12-28T16:20:00.000Z"
      }
    ],
    "totals": { "bookings": 42, "seats": 57, "cashCollected": 342000, "cashRefunded": 6000, "ticketsChecked": 118 }
  }
}
```

- `bookings`: made by the agent (`createdBy`). `cashCollected`: cash the agent recorded
  (`payment.recordedBy`), also for bookings that passengers made online. `cashRefunded`: cash the agent
  paid out.
- Include operator accounts that sold at the counter, or the totals will not match the daily sales.
- The same date rules (Cameroon time) and CSV format as the other reports.

**Tests:** the total equals the company's cash in `/reports/payment-methods` for the same dates. An agent gets 403.

---

## D7. Admin adds a company

**Why.** You chose on 2026-12-21 that companies can apply, or be added by an administrator. `POST
/operators` needs `operators:apply`, which administrators do not have.

**New endpoint:** `POST /admin/operators` (`operators:moderate`)

```json
{
  "company": { "name": "…", "email": "…", "phone": "…", "address": { "city": "Douala" }, "registrationNumber": "…" },
  "owner": { "fullName": "…", "email": "…", "phone": "…" }
}
```

- `company` has the rules of `POST /operators`, and `owner` those of `POST /operators/:id/staff`,
  which already creates such an account.
- In one transaction: create the company as `approved` with `approvedAt`, and create the owner with role
  `operator`. Send the owner the usual "set your password" email. Write it to the audit log.
- `409` when the company name, or the owner's email or phone number, is already in use, with `field` set
  to `company.name`, `owner.email` or `owner.phone`.

**Tests:** the owner can set a password, sign in and add a bus. If the owner's email is taken, no
company is left behind. A passenger or operator gets 403.

---

## Good to have later

- Move a booking to another trip or seat.
- Undo a boarding recorded by mistake.
- Drivers, assigned to trips.
- Two-step sign-in for administrators.
