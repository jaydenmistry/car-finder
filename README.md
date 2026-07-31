# Car Finder

Car Finder tracks used cars across a public Facebook Marketplace index and TrueCar. Its self-hosted dashboard shows what changed since the last scan and why each car made the shortlist.

**[Run locally](#run-locally)** · **[Explore the ranking rules](rules.mjs)** · **[Read the tests](watch.test.mjs)** · **[Deploy on Dokploy](DOKPLOY.md)**

![Car Finder dashboard showing three car listings with mileage, asking prices, market comparisons and saved selections](docs/dashboard.jpg)

*One live run tracked **200 active listings** (93 Marketplace and 107 TrueCar) and shortlisted **11**. The preview uses a public reference point and hides city names.*

## What counts as a price drop?

Two observations shaped the design of the [price tracker](track.mjs).

| Observation | How Car Finder handles it |
| --- | --- |
| A Lexus ES 300 went from $5,834 to $5,833 on the same listing. | Records a **$1 drop**. It earns zero extra ranking points after rounding. |
| An Infiniti M37 appeared at $8,000 on one site and $9,000 on another. Both ads had the same VIN. | Keeps the **$1,000 gap** out of price history. The buyer can compare the terms of each offer. |

The VIN identifies the vehicle. The listing URL identifies the offer. Keeping those identities separate prevents a second website's price from triggering a false discount. A [regression test](watch.test.mjs) reproduces both cases.

## How it works

| Stage | Implementation |
| --- | --- |
| **Collect** | [Playwright](refresh.mjs) reads a public index of Facebook Marketplace ads. A separate [TrueCar parser](dealers.mjs) extracts dealer inventory from search pages. After the initial scan, the hourly worker rotates through two of nine dealer searches per run. |
| **Screen** | [Distance and eligibility checks](rules.mjs) filter by radius, budget, mileage and title language. The [server](location.mjs) computes straight-line distances without embedding the configured search coordinates in the page. |
| **Track** | [Listing history](track.mjs) records distinct asking prices. The first scan establishes a baseline. If an ad disappears, its history stays available for 180 days so a returning ad can resume its timeline. |
| **Rank** | [Scoring rules](rules.mjs) show the point contribution of mileage, model year, trim, performance and price. Known damage can disqualify a car even when its title is clean. |
| **Compare** | The [dashboard](template.html) shows price and mileage differences between saved cars. Bookmarks and manually entered ads stay in browser storage. |

### Engineering decisions

- **Single writer, persistent state.** A [Node.js server](server.mjs) starts a separate refresh process. A file lock prevents overlapping checks, and each JSON file is replaced by an atomic rename. This keeps deployment simple for a single replica. Multiple writers would need coordinated storage.
- **Failure isolation.** A failed search retains its previous results. The dashboard shows source timestamps and warnings so a stale feed is visible even when the server is healthy.
- **Deployment checks.** In a Docker deployment test, all three state files matched byte for byte after replacing the container. The [HTTP tests](server.test.mjs) exercise authentication, origin checks and coordinate privacy. [Browser tests](browser-test.mjs) cover filtering, saving and comparison at desktop and mobile widths.

## Run locally

Use Node.js 20 or newer. From the repository root, install dependencies and start the tracker.

```sh
npm ci
npx playwright install --with-deps chromium
npm start
```

Open the URL printed by the server. The first scan starts automatically. While it runs, open **Marketplace** to see the reviewed examples. Save two cars and open **Saved** to compare them.

The bundled searches cover Japanese cars in one regional market. Set `CAR_FINDER_CENTER` privately as a comma-separated latitude and longitude to move the 30-mile search radius within that market. Use a public landmark for shared dashboards, since displayed distances can reveal an approximate search area.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the automated tests with local fixtures. |
| `npm run build` | Generate a standalone HTML snapshot using the latest available data. |
| `npm run test:browser` | Exercise the built snapshot in Chromium. |
| `npm run refresh` | Run a single collection cycle without the hourly scheduler. |

For continuous operation, see the [Docker Compose and Dokploy guide](DOKPLOY.md) for persistent storage, HTTPS and access control.

## Coverage and limits

Each search reads one batch of public results. The Marketplace index can lag or omit ads. Dealer history, title claims and manually reviewed notes may disagree. The score measures fit for the configured preferences. Verify the VIN, service records and total price before making an offer.
