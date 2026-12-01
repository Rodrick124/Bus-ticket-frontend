# TranspoHub frontend

A website for reserving specific seats on intercity buses in Cameroon. Travelers reserve online,
then pay at the agency. The requirements are in [docs/PRD.md](docs/PRD.md).

**This is a preview.** There is no backend yet. Agencies, trips and prices are invented, and
accounts and bookings are saved only in your browser. Passwords are not saved or checked, so don't
use a real one.

## Run it

You need Node.js 22.22 or later.

```sh
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm test` | Tests the booking rules and mock API |
| `npm run build` | Builds the site into `dist/` |
| `npm run preview` | Serves the built site |

The project uses React, Vite 8, Tailwind CSS 4, the Inter font and Lucide icons. Vite 8 does not
need `esbuild`, and it is not installed.

When you host the site, send all page addresses to `index.html`. Otherwise, reloading a page such as
`/bookings` will show a "not found" error.

## Where things are

| Path | Contents |
|---|---|
| `src/config.js` | Product name, fee, deadlines, support contacts and preview setting |
| `src/domain/` | Booking, search, date, validation and seat layout rules, without React |
| `src/api/` | The mock API and sample trips. Pages import only from `index.js`. |
| `src/components/` | Shared interface, including the bus plan and seat picker |
| `src/pages/` | Pages |
| `public/photos/` | Stock photos. Credits are below. |
| `src/styles.css` | Colors, fonts and bus styles |

## Connect the backend

1. Write an HTTP client with the same functions as `src/api/mock.js`, except `previewMarkPaid`.
   Server errors must become an `ApiError` with the same codes. Leave connection errors without a
   `code`, so pages can offer a retry.
2. Export the client from `src/api/index.js`.
3. Set `preview` to `false` in `src/config.js`. Then remove the mock API, the sample trips and the
   "Mark as paid" tool.

The mock API returns routes with the list of cities, and seats with each trip. The PRD's proposed API
returns seats separately and does not list routes, so agree on these differences before building it.

The server must make the final decision on prices, seats, deadlines, permissions and booking status.
The checks in the browser are only there to help travelers.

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

Search the code for `TBD`. These values are placeholders, not approved policies. The privacy page,
terms and support contacts also need real, approved content.
