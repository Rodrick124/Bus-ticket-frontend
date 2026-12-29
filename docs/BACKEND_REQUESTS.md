# Backend requests

What the site still needs from the backend (`Bus-ticket-backend`), checked against its code on
2026-12-28. All paths are under `/api/v1` and use the usual `{ success, message, data, meta }` answer.

## Done and connected

| # | Request | Where the site uses it |
|---|---|---|
| D1 | Limit on unpaid bookings | Seat page, checkout, super admin settings |
| D2 | Platform settings, except message texts | Super admin settings |
| D3 | Messages in French | Registration, account pages, counter booking |
| D4 | `GET /routes/popular` | Home page |
| D5 | Notifications for staff | Notification and account pages of companies and administrators |
| D6 | `GET /reports/agents` | Reports of companies and administrators |
| D7 | `POST /admin/operators` | Admin companies page |

## Still open (not needed for the pilot)

**Message texts (rest of D2).** The brief (§11.7) asks for a way to edit the message texts. Each text
now has two languages.

**Language of a notification.** `GET /notifications` should return `language` (`fr` or `en`) for each
item, as saved when it was sent. A screen reader then reads old messages in the right language.
Today the site assumes the account's language.

## Good to have later

- Move a booking to another trip or seat.
- Undo a boarding recorded by mistake.
- Drivers, assigned to trips.
- Two-step sign-in for administrators.
