# Bus Ticket Reservation API

REST API for searching buses, booking seats, and paying for bookings. This document describes what the server currently does, which differs from `Backend Specs.txt` in a few places (see [Differences from the spec](#differences-from-the-spec)).

- **Base URL (local):** `http://localhost:5000/api`
- **Format:** JSON. Send `Content-Type: application/json` with every request body.
- **Auth:** JWT bearer token

## Contents

- [Endpoint summary](#endpoint-summary)
- [Getting started](#getting-started)
- [Authentication](#authentication)
- [Conventions and errors](#conventions-and-errors)
- [Auth](#auth) · [Buses](#buses) · [Bookings](#bookings) · [Payments](#payments) · [Users](#users)
- [Data models](#data-models)
- [Booking flow](#booking-flow)
- [Known issues](#known-issues)
- [Differences from the spec](#differences-from-the-spec)

## Endpoint summary

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | [`/auth/register`](#post-authregister) | Public | Create an account |
| POST | [`/auth/login`](#post-authlogin) | Public | Log in |
| GET | [`/auth/profile`](#get-authprofile) | Logged in | Get the current user |
| GET | [`/buses`](#get-buses) | Public | Search buses |
| GET | [`/buses/:id`](#get-busesid) | Public | Get one bus |
| GET | [`/buses/:id/availability`](#get-busesidavailability) | Public | Get the number of free seats |
| POST | [`/buses`](#post-buses) | Admin | Create a bus |
| PUT | [`/buses/:id`](#put-busesid) | Admin | Update a bus |
| DELETE | [`/buses/:id`](#delete-busesid) | Admin | Delete a bus |
| POST | [`/bookings`](#post-bookings) | Logged in | Create a booking |
| GET | [`/bookings/user`](#get-bookingsuser) | Logged in | List my bookings |
| GET | [`/bookings/:id`](#get-bookingsid) | Booking owner | Get one booking |
| PUT | [`/bookings/:id/cancel`](#put-bookingsidcancel) | Booking owner | Cancel a booking |
| GET | [`/bookings/:id/ticket`](#get-bookingsidticket) | Booking owner | Get ticket data |
| GET | [`/bookings/:id/availability`](#get-bookingsidavailability) | Booking owner | Get booking and payment status |
| POST | [`/payments`](#post-payments) | Booking owner | Pay for a booking |
| GET | [`/payments/user`](#get-paymentsuser) | Logged in | List my payments |
| GET | [`/users/:id/bookings`](#get-usersidbookings) | That user, or admin | List a user's bookings |

"Admin" means the role `admin` or `super admin`.

## Getting started

Requires Node.js and a running MongoDB server.

1. Run `npm install`.
2. Create a `.env` file in the project root:

   | Variable | Example | Notes |
   |---|---|---|
   | `PORT` | `5000` | Defaults to `5000` |
   | `MONGO_URI` | `mongodb://localhost:27017/transpohub` | Required |
   | `JWT_SECRET` | a long random string | Required. Keep it private. |
   | `JWT_EXPIRES_IN` | `7d` | Defaults to `7d` |
   | `FRONTEND_URL` | `http://localhost:5173` | The only origin CORS allows. Defaults to `*`. |
   | `NODE_ENV` | `production` | Set in production to hide stack traces in errors |

3. Optionally load sample data with `npm run seed`. **This first deletes every user and bus in the database.** `npm run seed:destroy` deletes them without adding anything.
4. Run `npm run dev` (restarts on file changes) or `npm start`.

The seed creates three buses and two accounts, for local development only:

| Email | Password | Role |
|---|---|---|
| `admin@busapp.com` | `Admin1234` | `admin` |
| `user@busapp.com` | `User1234` | `user` |

## Authentication

Register or log in to get a `token`, then send it with each protected request:

```http
Authorization: Bearer <token>
```

Tokens last 7 days by default. There is no refresh or logout endpoint. To log out, delete the token on the client; when a token expires, log in again.

| Status | `message` | Cause |
|---|---|---|
| 401 | `Not authorized, no token` | Header missing or not a `Bearer` header |
| 401 | `Not authorized, token failed` | Token invalid or expired |
| 401 | `User not found` | The token's account no longer exists |
| 403 | `Admin access required` | Admin endpoint called by a non-admin |

Every protected endpoint can return these 401 responses, so they are not repeated below.

New accounts always get the role `user`. No endpoint changes roles; that has to be done in the database. The `casher` role exists but has no extra permissions.

## Conventions and errors

**IDs.** The `:id` in a URL, and `busId` and `bookingId` in request bodies, are always a MongoDB `_id` (24 hex characters). The readable `BK-...` code in a booking's `bookingId` field is for display only and does not work as an ID.

**Dates.** `createdAt` and `updatedAt` are ISO 8601 UTC timestamps. A bus's `date`, `departure`, and `arrival` are plain strings. The seed data uses `YYYY-MM-DD` and 24-hour `HH:MM`, but nothing enforces that.

**Errors** have a `message`:

```json
{ "message": "Bus not found" }
```

Unknown routes (404) and malformed JSON (500) also include a `stack` field unless `NODE_ENV=production`.

An ID that is not a MongoDB `_id`, a missing or invalid field, or a duplicate unique value gets `400` with a `message`.

---

## Auth

### POST /auth/register

Creates an account and logs it in.

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | string | Yes | |
| `email` | string | Yes | Must be unique. Stored in lowercase. Format is not checked. |
| `password` | string | Yes | Must be a JSON string. No minimum length. |

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "Passw0rd"
}
```

**201 Created**

```json
{
  "user": {
    "id": "6b201f3cf4ca1255201e82f9",
    "name": "Jane Doe",
    "email": "jane@example.com",
    "role": "user"
  },
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

| Status | `message` |
|---|---|
| 400 | `Name, email, and password are required` |
| 400 | `Email already registered` |

### POST /auth/login

| Field | Type | Required |
|---|---|---|
| `email` | string | Yes |
| `password` | string | Yes |

**200 OK**: same body as [register](#post-authregister).

| Status | `message` |
|---|---|
| 400 | `Email and password are required` |
| 401 | `Invalid credentials` |

### GET /auth/profile

Returns the logged-in user. The user is the whole response body, not wrapped in `user`, and the ID field is `_id` rather than the `id` that register and login return.

**200 OK**

```json
{
  "_id": "6b201f3cf4ca1255201e82f9",
  "name": "Jane Doe",
  "email": "jane@example.com",
  "role": "user",
  "createdAt": "2026-12-14T16:54:20.490Z",
  "updatedAt": "2026-12-14T16:54:20.490Z",
  "__v": 0
}
```

---

## Buses

### GET /buses

Returns all matching buses, newest first, with no pagination. Filters are optional and combine with AND.

| Query parameter | Match |
|---|---|
| `from` | Contains, case-insensitive (`nai` matches `Nairobi`) |
| `to` | Contains, case-insensitive |
| `type` | Contains, case-insensitive (`sleeper` also matches `Semi-Sleeper`) |
| `date` | Exact string, e.g. `2026-09-10` |
| `minPrice` | Price is at least this number |
| `maxPrice` | Price is at most this number |

`from`, `to`, and `type` are matched as written. A price that is not a number gets `400`.

```http
GET /api/buses?from=nairobi&to=mombasa&maxPrice=4000
```

**200 OK**: an array of buses, or `[]` if none match.

```json
[
  {
    "_id": "6b201f3bdcc2ef296bbf76c4",
    "company": "TranspoHub",
    "agency": "City Express",
    "plateNumber": "ABC-1234",
    "from": "Nairobi",
    "to": "Mombasa",
    "departure": "08:00",
    "arrival": "16:00",
    "duration": "8h",
    "price": 3500,
    "type": "Sleeper",
    "seats": 40,
    "availableSeats": 40,
    "amenities": ["AC", "Wi-Fi", "Snacks"],
    "image": "https://example.com/bus-1.jpg",
    "date": "2026-09-10",
    "createdAt": "2026-12-14T16:54:19.610Z",
    "updatedAt": "2026-12-14T16:54:19.610Z",
    "__v": 0
  }
]
```

### GET /buses/:id

**200 OK**: a single [bus](#bus).

| Status | `message` |
|---|---|
| 404 | `Bus not found` |

### GET /buses/:id/availability

**200 OK** (a 4-seat bus with 2 seats left)

```json
{
  "availableSeats": 2,
  "seatMap": [
    { "seatNumber": "S1", "available": true },
    { "seatNumber": "S2", "available": true },
    { "seatNumber": "S3", "available": false },
    { "seatNumber": "S4", "available": false }
  ]
}
```

`seatMap` marks the seats held by bookings that are not cancelled.

| Status | `message` |
|---|---|
| 404 | `Bus not found` |

### POST /buses

Admin only.

| Field | Type | Required | Notes |
|---|---|---|---|
| `company` | string | Yes | |
| `agency` | string | Yes | |
| `plateNumber` | string | Yes | Must be unique |
| `from` | string | Yes | |
| `to` | string | Yes | |
| `departure` | string | Yes | e.g. `08:00` |
| `arrival` | string | Yes | e.g. `16:00` |
| `duration` | string | Yes | e.g. `6h 30m` |
| `price` | number | Yes | Per seat |
| `type` | string | Yes | Free text, e.g. `Sleeper`, `Deluxe` |
| `seats` | number | Yes | Total seats, at least 1 |
| `availableSeats` | number | No | Defaults to `seats` |
| `amenities` | string[] | No | Defaults to `[]` |
| `image` | string | No | Image URL |
| `date` | string | No | e.g. `2026-09-10` |

**201 Created**: the new [bus](#bus).

| Status | `message` |
|---|---|
| 403 | `Admin access required` |

A missing required field or a duplicate `plateNumber` gets `400`.

### PUT /buses/:id

Admin only. Send just the fields to change.

> **Changing `seats` resets availability.** If you send `seats` without a non-zero `availableSeats`, `availableSeats` becomes the new `seats` value, even if seats are already booked. Send both together.

```json
{ "price": 3800 }
```

**200 OK**: the updated [bus](#bus).

| Status | `message` |
|---|---|
| 403 | `Admin access required` |
| 404 | `Bus not found` |

### DELETE /buses/:id

Admin only. **200 OK**: `{ "message": "Bus removed" }`.

| Status | `message` |
|---|---|
| 403 | `Admin access required` |
| 404 | `Bus not found` |

---

## Bookings

Except for `GET /users/:id/bookings`, admins cannot view or change other users' bookings.

### POST /bookings

Creates an unpaid booking and takes its seats off the bus's `availableSeats`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `busId` | string | Yes | The bus's `_id` |
| `seats` | string[] | Yes | Seat labels, e.g. `["S1", "S2"]` |
| `passenger.name` | string | Yes | |
| `passenger.phone` | string | Yes | |
| `passenger.email` | string | Yes | |
| `passenger.idNumber` | string | Yes | |
| `total` | number | Yes | Must equal `price` × number of seats. |

One passenger is recorded per booking, however many seats it has.

```json
{
  "busId": "6b201f3bdcc2ef296bbf76c4",
  "seats": ["S1", "S2"],
  "passenger": {
    "name": "Jane Doe",
    "phone": "+254700000000",
    "email": "jane@example.com",
    "idNumber": "12345678"
  },
  "total": 7000
}
```

**201 Created**: the booking is the whole response body. `user` and `bus` are IDs here.

```json
{
  "_id": "6b201f4c1fc71d30b97073bc",
  "bookingId": "BK-1797267276685-898",
  "user": "6b201f3cf4ca1255201e82f9",
  "bus": "6b201f3bdcc2ef296bbf76c4",
  "passenger": {
    "name": "Jane Doe",
    "phone": "+254700000000",
    "email": "jane@example.com",
    "idNumber": "12345678"
  },
  "seats": ["S1", "S2"],
  "total": 7000,
  "status": "Pending",
  "paymentStatus": "Unpaid",
  "createdAt": "2026-12-14T16:54:36.688Z",
  "updatedAt": "2026-12-14T16:54:36.688Z",
  "__v": 0
}
```

| Status | `message` |
|---|---|
| 400 | `busId, seats, passenger, and total are required` |
| 400 | `passenger needs name, phone, email, and idNumber` |
| 400 | `Invalid seats` (empty, repeated or unknown labels) |
| 400 | `Total does not match the price` |
| 409 | `Seats already booked`, with the labels in `seats` |
| 404 | `Bus not found` |

Two requests for the same seat cannot both succeed.

### GET /bookings/user

**200 OK**: an array of the logged-in user's [bookings](#booking), with `bus` expanded to the full bus object. Returns `[]` if there are none.

### GET /bookings/:id

**200 OK**: the [booking](#booking), with `bus` expanded to the full bus and `user` to `{ _id, name, email }`.

| Status | `message` |
|---|---|
| 403 | `Forbidden` (not your booking) |
| 404 | `Booking not found` |

### PUT /bookings/:id/cancel

Sets `status` to `Cancelled` and returns the seats to the bus. No request body. `paymentStatus` does not change, and no refund is made.

**200 OK**: the updated [booking](#booking), with `bus` expanded. The `availableSeats` inside it is the value from before the cancellation, so fetch the bus again for the current count.

| Status | `message` |
|---|---|
| 403 | `Forbidden` |
| 404 | `Booking not found` |

Cancelling an already cancelled booking changes nothing.

### GET /bookings/:id/ticket

Returns ticket data for the client to display. It is not a PDF, and it is returned for unpaid and cancelled bookings too, so check `status` and `paymentStatus`.

**200 OK**

```json
{
  "bookingId": "BK-1797267276685-898",
  "passenger": {
    "name": "Jane Doe",
    "phone": "+254700000000",
    "email": "jane@example.com",
    "idNumber": "12345678"
  },
  "route": "Nairobi to Mombasa",
  "departure": "08:00",
  "arrival": "16:00",
  "date": "2026-09-10",
  "seats": ["S1", "S2"],
  "total": 7000,
  "status": "Confirmed",
  "paymentStatus": "Paid",
  "createdAt": "2026-12-14T16:54:36.688Z"
}
```

If the bus has no `date`, `date` is the time the booking was made, not the travel date.

| Status | `message` |
|---|---|
| 403 | `Forbidden` |
| 404 | `Booking not found` |

### GET /bookings/:id/availability

Despite its name, this returns the booking's status, not seat availability.

**200 OK**

```json
{ "status": "Pending", "paymentStatus": "Unpaid" }
```

| Status | `message` |
|---|---|
| 403 | `Forbidden` |
| 404 | `Booking not found` |

---

## Payments

### POST /payments

Records a payment and sets the booking to `Confirmed` and `Paid`. **No payment provider is connected**: every valid request succeeds and no money moves.

| Field | Type | Required | Notes |
|---|---|---|---|
| `bookingId` | string | Yes | The booking's `_id`, **not** its `BK-...` code |
| `amount` | number | Yes | Must equal the booking's `total`. |
| `paymentMethod` | string | Yes | Free text, e.g. `mpesa`, `card` |

```json
{
  "bookingId": "6b201f4c1fc71d30b97073bc",
  "amount": 7000,
  "paymentMethod": "mpesa"
}
```

**201 Created**

```json
{
  "_id": "6b201f52b9fad0a90f80c558",
  "booking": "6b201f4c1fc71d30b97073bc",
  "user": "6b201f3cf4ca1255201e82f9",
  "amount": 7000,
  "paymentMethod": "mpesa",
  "status": "Completed",
  "transactionId": "TRX-1797267282670-1362",
  "createdAt": "2026-12-14T16:54:42.671Z",
  "updatedAt": "2026-12-14T16:54:42.671Z",
  "__v": 0
}
```

| Status | `message` |
|---|---|
| 400 | `bookingId, amount, and paymentMethod are required` |
| 403 | `Forbidden` (not your booking) |
| 404 | `Booking not found` |
| 400 | `Amount does not match the booking total` |
| 409 | `This booking cannot be paid` (cancelled, or already paid) |

### GET /payments/user

**200 OK**: an array of the logged-in user's [payments](#payment), with `booking` expanded to the full booking. The `bus` inside that booking is only an ID.

---

## Users

### GET /users/:id/bookings

Users can list their own bookings; admins can list anyone's.

**200 OK**: an array of [bookings](#booking), with `bus` expanded. An unknown user ID returns `[]` to an admin.

| Status | `message` |
|---|---|
| 403 | `Forbidden` |

---

## Data models

Every record also has `_id`, `createdAt`, `updatedAt`, and `__v` (internal; ignore it).

### User

| Field | Type | Notes |
|---|---|---|
| `name` | string | |
| `email` | string | Unique, lowercase |
| `role` | string | `user` (default), `admin`, `super admin`, `casher` |

The password is stored as a bcrypt hash and never returned.

### Bus

| Field | Type | Notes |
|---|---|---|
| `company`, `agency` | string | |
| `plateNumber` | string | Unique |
| `from`, `to` | string | |
| `departure`, `arrival`, `duration` | string | |
| `price` | number | Per seat |
| `type` | string | |
| `seats` | number | Total seats |
| `availableSeats` | number | Seats left |
| `amenities` | string[] | |
| `image`, `date` | string | Optional; left out of the response when not set |

### Booking

| Field | Type | Notes |
|---|---|---|
| `bookingId` | string | Display code, `BK-...` |
| `user` | ID or object | |
| `bus` | ID or object | |
| `passenger` | object | `name`, `phone`, `email`, `idNumber` |
| `seats` | string[] | |
| `total` | number | |
| `status` | string | `Pending` (default), `Confirmed`, `Cancelled` |
| `paymentStatus` | string | `Unpaid` (default), `Paid` |

### Payment

| Field | Type | Notes |
|---|---|---|
| `booking` | ID or object | |
| `user` | ID | |
| `amount` | number | |
| `paymentMethod` | string | |
| `status` | string | Always `Completed` for now; `Pending` and `Failed` are defined but unused |
| `transactionId` | string | Unique, `TRX-...` |

## Booking flow

| Step | Request | Result |
|---|---|---|
| 1. Search | `GET /buses?from=&to=&date=` | Choose a bus and keep its `_id` |
| 2. Check seats | `GET /buses/:id/availability` | Use `availableSeats` |
| 3. Log in | `POST /auth/login` | Keep the `token` |
| 4. Book | `POST /bookings` | Booking is `Pending` / `Unpaid`; keep its `_id` |
| 5. Pay | `POST /payments` | Booking is `Confirmed` / `Paid` |
| 6. Show ticket | `GET /bookings/:id/ticket` | Display the ticket |

Seats are taken at step 4, not step 5. Unpaid bookings never expire, so their seats stay taken until the booking is cancelled.

```js
const API = 'http://localhost:5000/api';

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message);
  return data;
}

const { token } = await api('/auth/login', {
  method: 'POST',
  body: { email: 'user@busapp.com', password: 'User1234' },
});

const [bus] = await api('/buses?from=nairobi&to=mombasa');
const seats = ['S1', 'S2'];

const booking = await api('/bookings', {
  method: 'POST',
  token,
  body: {
    busId: bus._id,
    seats,
    passenger: {
      name: 'Jane Doe',
      phone: '+254700000000',
      email: 'jane@example.com',
      idNumber: '12345678',
    },
    total: bus.price * seats.length,
  },
});

await api('/payments', {
  method: 'POST',
  token,
  body: { bookingId: booking._id, amount: booking.total, paymentMethod: 'mpesa' },
});

const ticket = await api(`/bookings/${booking._id}/ticket`, { token });
```

## Known issues

- No payment provider is connected: `POST /payments` moves no money.
- Unpaid bookings never expire, and booking stays open until the bus is deleted.
- Staff have no way to record a counter payment for a traveler's booking.
- There is no email verification, password reset or profile editing, and no rate limiting.
- `PUT /buses/:id` changes `availableSeats` without regard to existing bookings.

## Differences from the spec

| `Backend Specs.txt` | Current behavior |
|---|---|
| `GET /bookings/:id/qrcode` | Not implemented (404) |
| Ticket is metadata or a PDF | Metadata only |
| `GET /auth/profile` returns `{ user }` | Returns the user directly |
| `POST /bookings` returns `{ booking }` | Returns the booking directly |
| `POST /payments` returns `{ payment }` | Returns the payment directly |
| Not mentioned | `GET /bookings/:id/availability` exists |
