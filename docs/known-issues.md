# Known issues

## Not verified yet

- **Firestore emulator tests** (`npm --prefix frontend run test:emulator` and
  `test:e2e:firestore`) have never run: they need Java 25, which is not installed on the
  development PC. Transactions, indexes, the rules and the seed script are therefore only
  tested against in-memory stand-ins. Run both before going live.
- **The Docker image** has not been built: Docker Desktop was not running.
- **A real Cloudinary upload** has not been tried. The browser tests answer in its place.

## Accepted limits

- Rate-limit counters live in memory. With several API instances each one counts
  separately, until `RATE_LIMIT_STORAGE_URI` points to Redis.
- While Firestore is unreachable, API requests keep retrying for more than 50 seconds
  before they fail. Shoppers see a translated error after 15 seconds, when the site stops
  waiting, and `/ready` answers 503 within seconds. A long outage could still use up the
  API's workers.
- The contact form and review photos stay hidden with the real API: there is no admin
  screen for messages, and anonymous uploads would invite abuse. The contact page offers
  WhatsApp instead.
- Searching orders by phone puts the number in the request address
  (`GET /admin/orders?search=`). The API does not log it, but the hosting platform's own
  access log may.
- Demo products use pictures bundled with the storefront. The API accepts only `https`
  pictures, so adding one to a demo product means removing the bundled ones first.
- A first visit loads about 200 kB of compressed scripts. About 150 kB of it (the
  libraries) stays cached when a new version is published.
- The catalog is kept in each API process for 30 seconds. With several instances, a price
  or stock change can take that long to reach all of them, plus the CDN's cache. Orders
  always use the current price and stock.

## Development PC

- Windows Smart App Control blocks `grpcio` 1.86.1. `backend/requirements-dev.txt` pins
  1.74.0 on Windows only; production on Linux is not affected.
