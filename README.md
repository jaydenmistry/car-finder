# Car Finder

Car Finder tracks Japanese cars across marketplaces and dealer inventories. Its self-hosted dashboard shows what changed since the last scan and why each car made the shortlist.

**[Run locally](#run-locally)** · **[Explore the ranking rules](ranking.mjs)** · **[Read the ranking tests](ranking.test.mjs)** · **[Deploy on Dokploy](DOKPLOY.md)**

![Car Finder homepage with a silver Lexus on a city expressway at night](docs/home.jpg)

## Inside the dashboard

![Three recommended sedans with asking prices, personal scores and confidence levels](docs/dashboard.jpg)

**[Compact list](docs/list.jpg)** · **[Desktop details](docs/details.jpg)** · **[Mobile details](docs/mobile.jpg)**

*A local scan found **743 active ads** and **41 shortlisted vehicles**. Direct inventory from seven dealer sites added **131 distinct VINs** missing from other sources. Dealers supplied **64 CARFAX links**. These counts describe one snapshot. The screenshots use a public reference point and hide city names.*

The dashboard opens on **Best matches**. Choose photo cards or a compact list. Each browser remembers the layout for the signed-in account.

Open a car to see its trim, engine, horsepower, mileage, title and VIN. The [detail panel](public/details.js) slides in from the right on desktop and fills the screen on mobile. Use the arrow keys to move between listings, or enlarge a photo and step through the gallery. Closing the panel returns you to the same place in the results.

## Why did this car rank higher?

Open **Personal match → How this score works** for a breakdown out of 100. The [ranking engine](ranking.mjs) applies the same rules in the collector, hosted dashboard and portable snapshot. [Pairwise tests](ranking.test.mjs) capture tradeoffs between age, equipment, power, price and mileage.

| Factor | Points | Evidence |
| --- | ---: | --- |
| Market value | 32 | Local asking prices, a reviewed reference, a guide or a source rating. An unknown price benchmark earns a neutral 16. |
| Performance | 15 | Acceleration or power when known, then model and engine clues. |
| Mileage | 14 | Documented service softens the penalty above 100,000 miles. |
| Equipment | 12 | Trim and package names favor higher specifications. |
| History | 10 | Title, accident information and service records. |
| Affordability | 8 | A $2,000 Lexus preference affects this component alone. The actual ask still controls savings and budget limits. |
| Model year | 6 | Newer vehicles score higher. |
| Body style | 3 | Sedans receive the bonus. |

**Compare asking prices** lists the offers behind each local estimate. A median requires three other VINs observed in the past 90 days, within two model years and 25,000 miles. The algorithm groups similar models, seller types, body styles and history, checks trim and available powertrain details, and takes one recent ask per VIN. Archived offers retain their last observed ask. Final transaction prices and dealer fees are unknown.

**Best matches** shows the highest-ranked eligible offer per vehicle. It requires at least 60 points, a clean title indication and a performance or equipment match. A score comes with an evidence confidence level. An unresolved incident keeps a car out of the shortlist. One documented minor accident with repair receipts carries a four-point penalty and a visible warning.

**More → Direct dealers** opens dealership inventory. Select **Filters → CARFAX link** to isolate dealer-provided reports. The [inventory adapters](inventory.mjs) associate the link with its vehicle on the dealer page. Other listings with the same VIN inherit the link. Missing links fall back to labeled VIN or dealership searches when enough information is available. Report availability can change.

**Read report text** processes a report you can access in your own browser. The [summary](reports.mjs) checks the VIN when present and looks for common service, owner, mileage, accident and title phrases. Check the original document before acting. Car Finder never requests CARFAX reports automatically or stores pasted report text. Any signed-in member can use **Review records** to share verified findings or place a hold. [Version checks](server.test.mjs) prevent one reviewer from silently overwriting another's changes.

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
| **Collect** | [Playwright](refresh.mjs) reads public search results for Facebook Marketplace and rotates through five more sources on CarSearch.Pro. A separate [TrueCar parser](dealers.mjs) extracts dealer inventory from search pages. After the initial scan the worker rotates through six of 31 TrueCar searches, up to three pages each, and two of seven [direct dealer sites](inventory.mjs) per hour. New dealer feeds run on their first cycle. |
| **Screen** | [Distance and eligibility checks](rules.mjs) filter by radius, budget, mileage and title language. The [server](location.mjs) computes straight-line distances without embedding the configured search coordinates in the page. |
| **Track** | [Listing history](track.mjs) records distinct asking prices. The first scan establishes a baseline. If an ad disappears, its history stays available for 180 days so a returning ad can resume its timeline. |
| **Rank** | [Scoring rules](ranking.mjs) show the point contribution of mileage, model year, trim, performance and price. Known damage can disqualify a car even when its title is clean. |
| **Inspect** | A [detail lookup](listing.mjs) checks the VIN on TrueCar or the listing ID and original URL on CarSearch.Pro before showing extra photos, specs, seller notes and history warnings. |
| **Compare** | The [dashboard](template.html) shows price and mileage differences between saved cars. Bookmarks and manual entries stay in browser storage, separated by account. |

### Engineering decisions

- **Single writer, persistent state.** A [Node.js server](server.mjs) starts a separate refresh process. A file lock prevents overlapping checks, and each JSON file is replaced by an atomic rename. This keeps deployment simple for a single replica. Multiple writers would need coordinated storage.
- **Failure isolation.** A failed search retains its previous results. The dashboard shows source timestamps and warnings so a stale feed is visible even when the server is healthy.
- **On-demand details.** The panel shows tracked data immediately. The server limits supplemental lookups to two at a time and caches up to 60 responses for 15 minutes. A late response cannot replace the car you are now viewing. If the source fails, the original listing and its price history remain available.
- **Invite-only access.** [GitHub OAuth with PKCE](github.mjs) and [WebAuthn passkeys](auth.mjs) identify the same account. Permanent GitHub IDs protect invitations against username changes. The [account store](accounts.mjs) uses SQLite foreign keys to revoke sessions and passkeys when a member is removed.
- **Deployment checks.** Docker replacement tests preserved listing history, an active session and a working passkey. The [HTTP tests](server.test.mjs) exercise authentication, origin checks and coordinate privacy. [Browser tests](browser-test.mjs) cover filtering, saving and comparison at desktop and mobile widths. A [virtual authenticator](tests/auth-browser.mjs) exercises enrollment and sign-in across a server restart.

## Finding owner listings

The **Owners** queue holds leads until you check the title. The personal **Confirm clean title** action moves the ad to **Saved** on this browser. You can undo it. Shared checks apply to the whole dashboard, while bookmarks remain private. For listings with an unknown seller, open the car and choose **Mark as owner listing** once you verify ownership.

| Source | How it enters the dashboard |
| --- | --- |
| Facebook Marketplace | Hourly [CarSearch.Pro](https://carsearch.pro/) index searches by make and price band. Seller type is unknown by default. |
| PrivateAuto, Autotrader, Cars.com, CarGurus, eBay Motors | Two index searches rotate each hour. PrivateAuto results go to Owners. Other results go to Unreviewed unless flagged. Auction bids and detected title brands are excluded. |
| Craigslist and Autotrader alerts | Optional [forwarding webhook](DOKPLOY.md#optional-email-alerts) for direct listing links. [Set up saved-search alerts](https://www.craigslist.org/about/help/account/features/alerts) and use **Owners → Paste alert** to extract supported direct links. Open tracking redirects separately. The app never connects to your mailbox. |
| MarketCheck | Optional [private-party lookup](https://docs.marketcheck.com/docs/api/cars/inventory/private-party-search) loads up to three pages per search within a shared monthly limit. Results and checks disappear when you close the dialog. See [setup and privacy](DOKPLOY.md#optional-marketcheck-search). |
| OfferUp, ClubLexus, MyG37, CarMax, Carvana, CARFAX | Direct listing links via **Add listing**, **Paste alert** or the webhook. Search links also include AutoTempest. |
| Dealership websites | Public inventory pages from seven local dealerships. Unconfirmed titles wait for review. |
| TrueCar | Direct dealer search results with reported clean titles. Matching VINs link to other offers and share history warnings. |

The **Source** filter separates offers from different sites. Outside Best matches, counts represent ads, so a vehicle may appear more than once. A confirmed sold ad remains archived even if its mirror resurfaces. The initial time the tracker sees an ad can differ from the date it was posted.

## Run locally

Use Node.js 24 LTS and a current browser with passkey support. Run these commands from the repository root.

```sh
npm ci
npx playwright install --with-deps chromium
```

Create a private `.env` with `CAR_FINDER_OWNER_ID` set to your numeric GitHub ID. The GitHub CLI prints it with `gh api user --jq .id`. Leave the origin unset for localhost. The public homepage works without credentials. The dashboard stays locked until you sign in.

1. Run `npm start` to serve the app and start the tracker.
2. In a second terminal, run `npm run setup`. Open the private one-time link within 15 minutes and register an owner passkey. No GitHub sign-in is needed for this step.
3. Open **More → Marketplace** to see the reviewed examples while the first scan runs. Save two cars, then open **Saved** to compare them.
4. To enable GitHub sign-in and invite others, configure a [GitHub OAuth app](DOKPLOY.md#setup) for the same origin. Use **Account → Manage access** to grant or revoke access.

The bundled searches cover Japanese cars in one regional market. Set `CAR_FINDER_CENTER` privately as a comma-separated latitude and longitude to move the 60-mile search radius within that market. Use a public landmark for shared dashboards, since displayed distances can reveal an approximate search area.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the automated tests with local fixtures. |
| `npm run build` | Generate a private offline HTML snapshot. Keep this file off public web servers because it embeds listings without login. |
| `npm run test:browser` | Check the built snapshot and an isolated authenticated server in Chromium. |
| `npm run refresh` | Run a single collection cycle without the hourly scheduler. |

For continuous operation, see the [Docker Compose and Dokploy guide](DOKPLOY.md) for persistent storage, HTTPS and access control.

## Coverage and limits

Automatic searches have bounded page counts. Some dealers expose only the first batch of results. Sources can block requests or change their layouts. The [regional lookup table](cities.json) includes city centers from the [US Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and public listing areas. The Marketplace index can lag or omit ads. The panel labels factory specs for reviewed models. A missing trim or engine can come from an explicit label in the ad title. Fields without a source stay marked **Not listed**. Dealer history, title claims and manually reviewed notes may disagree. The score measures fit for the configured preferences. Verify the VIN, service records and total price before making an offer.
