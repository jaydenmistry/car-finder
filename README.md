# Car Finder

Car Finder tracks Japanese cars across marketplaces and dealer inventories. Its self-hosted dashboard shows what changed since the last scan and why each car made the shortlist.

**[Run locally](#run-locally)** · **[Explore the ranking rules](ranking.mjs)** · **[Read the ranking tests](ranking.test.mjs)** · **[Deploy on Dokploy](DOKPLOY.md)**

![Car Finder homepage with a silver Lexus on a city expressway at night](docs/home.jpg)

## Inside the dashboard

![Three recommended sedans with asking prices, personal scores and reliability](docs/dashboard.jpg)

**[Compact list](docs/list.jpg)** · **[Desktop details](docs/details.jpg)** · **[Title check](docs/verify.jpg)** · **[Mobile details](docs/mobile.jpg)**

*A local scan found **981 active ads**, **45 best matches** and **52 cars waiting on a title check**. Direct inventory from seven dealer sites added **322 distinct VINs** missing from other sources. Dealers supplied **136 CARFAX links**. These counts describe one snapshot. The screenshots use a public reference point and hide city names.*

The dashboard opens on **Best matches**. **Needs a check** sits next to it and holds the cars that would qualify after one confirmation. Choose photo cards or a compact list. Each browser remembers its layout, and saved cars follow the account to every device.

Open a car to see its trim, engine, horsepower, mileage, title and VIN. The [detail panel](public/details.js) slides in from the right on desktop and fills the screen on mobile. Use the arrow keys to move between listings, or enlarge a photo and step through the gallery. Closing the panel returns you to the same place in the results.

### On an iPhone

Add Car Finder to your Home Screen and it opens like an app. The launch screen shows a car in the dark, and its headlights come on while the list loads. A floating bar holds Discover, Saved, Owners and search. Pull a car or a window down to close it. The last list stays on the phone, so it opens without a signal. The app keeps you logged in for 30 days after each use and can send its own alerts. See the [installation steps](DOKPLOY.md#iphone-app).

## Why did this car rank higher?

Open **Personal match → How this score works** for a breakdown out of 100. The [ranking engine](ranking.mjs) applies the same rules in the collector, hosted dashboard and portable snapshot. [Pairwise tests](ranking.test.mjs) capture tradeoffs between age, equipment, power, price and mileage.

| Factor | Points | Evidence |
| --- | ---: | --- |
| Market value | 25 | Nearby asking prices, tempered by the source's own price rating. A gap smaller than the usual error of the estimate counts as a fair price. |
| Reliability | 20 | Brand order from a used-car survey, minus points for defects confirmed by a recall, bulletin, warranty extension or settlement. |
| Performance | 13 | Factory horsepower for the engine in the car, then model and engine clues. |
| Mileage | 12 | Documented service softens the penalty above 100,000 miles. |
| Equipment | 10 | Trim names, read the way each maker uses them. |
| History | 8 | Title, accident information and service records. |
| Affordability | 5 | A $2,000 Lexus preference affects this component alone. The actual ask still controls savings and budget limits. |
| Model year | 4 | Newer vehicles score higher. |
| Body style | 3 | Sedans receive the bonus. |

**Reliability** separates cars that share a badge. A 2017 Infiniti Q50 3.0t loses points because its turbos can leak oil, and the panel says the factory covers them for 10 years or 120,000 miles. Each [known defect](cars.mjs) lists the affected years and engine, what to ask the seller and a link to the source. Complete service records add points back.

**Compare asking prices** lists the offers behind each estimate. The tracker takes the nearest nine cars within four model years and 50,000 miles that share the model, engine, body and a similar trim, then restates each ask at the target car's year and mileage. The adjustment rates come from the local ads themselves. A test on 577 local cars hid each price and predicted it from the rest. The typical miss stayed near 7%, and 65% more cars got an estimate than with a plain median of close matches. An estimate needs at least three cars and takes one recent ask per VIN. Private ads fall back to dealer asks, and the label says so. Final transaction prices and dealer fees are unknown.

**Best matches** shows the highest-ranked eligible offer per vehicle. It requires at least 60 points, or 68 for a car at $20,000 or more since lower prices are preferred. It also needs a clean title indication, a performance or equipment match and about 170 horsepower. A model with a serious known defect also needs complete service records. An unresolved incident keeps a car out of the shortlist. One documented minor accident with repair receipts carries a four-point penalty and a visible warning.

**Needs a check** keeps unconfirmed cars apart without hiding them. **Verify title** walks through the VIN report, the numbers on the car and the title itself, then records which document you checked. The car moves to Best matches for everyone and the check can be undone. A title brand found on any site blocks the confirmation. When one source reports a clean title, the same VIN carries that report to its other offers, so a cheaper listing of the same car can rank first.

**Add VIN** is for ads that don't list one, which is most of Facebook. Open the car and enter the VIN the seller sends you. The app catches most typos, says so when the VIN belongs to a different car, and fills in the engine and transmission. It also connects the car to offers with the same VIN on other sites, so their prices and history warnings show up too. A title you already checked stays checked.

**Remove car** takes a car off every list when its ad is gone or you've ruled it out. It waits under **More → Archived** in case you want it back. If you typed a wrong mileage, tap it in the car's details to correct it.

**More → Direct dealers** opens dealership inventory. Select **Filters → CARFAX link** to isolate dealer-provided reports. The [inventory adapters](inventory.mjs) associate the link with its vehicle on the dealer page. Other listings with the same VIN inherit the link. Any other car with a VIN links to its page on CARFAX, which exists while a dealer lists the car there. Tap the VIN to copy it. Report availability can change.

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
| **Collect** | [Playwright](refresh.mjs) reads public search results for Facebook Marketplace and rotates through five more sources on CarSearch.Pro. A separate [TrueCar parser](dealers.mjs) reads every page of a search, eight pages an hour. An unfinished search keeps its pages and continues on the next run. Three of eleven [direct dealer sources](inventory.mjs) are read in full each hour. Four of them are franchise dealers, and one of those covers the stores of the whole Nalley group. New dealer feeds run on their first cycle. |
| **Decode** | Each new VIN goes to NHTSA's free [decoder](specs.mjs) once for its engine, gearbox and body. Its horsepower field sometimes belongs to another engine in the same model line, so a table of factory ratings comes first. |
| **Screen** | [Distance and eligibility checks](rules.mjs) filter by radius, budget, mileage and title language. The budget is $22,000 before tax and dealer fees. TrueCar and the franchise dealers quote prices that can include fees, so those may read up to $2,000 higher. The panel names the fee when the dealer lists it. The [server](location.mjs) computes straight-line distances without embedding the configured search coordinates in the page. |
| **Track** | [Listing history](track.mjs) records distinct asking prices. The first scan establishes a baseline. If an ad disappears, its history stays available for 180 days so a returning ad can resume its timeline. |
| **Rank** | [Scoring rules](ranking.mjs) show the point contribution of mileage, model year, trim, performance and price. Known damage can disqualify a car even when its title is clean. |
| **Inspect** | A [detail lookup](listing.mjs) checks the VIN on TrueCar or the listing ID and original URL on CarSearch.Pro before showing extra photos, specs, seller notes and history warnings. |
| **Compare** | The [dashboard](template.html) lines up price, mileage, power and reliability for saved cars. Saves and manual entries are stored with the [account](accounts.mjs). |
| **Notify** | An optional [Discord webhook](notify.mjs) hears about new matches, price drops of $100 or more and saved cars that disappear. A price drop has to beat the lowest ask seen so far, so an offer that drops out for a day does not look like a discount. The iPhone app can send the same news as its own [alerts](push.mjs). |

### Engineering decisions

- **Single writer, persistent state.** A [Node.js server](server.mjs) starts a separate refresh process. A file lock prevents overlapping checks, and each JSON file is replaced by an atomic rename. This keeps deployment simple for a single replica. Multiple writers would need coordinated storage.
- **Failure isolation.** A failed search retains its previous results. An inventory that loses half its cars at once is treated as a partial answer until the next check agrees. The dashboard warns when a source has been silent for 12 hours.
- **Light pages.** The hosted dashboard links its photos and compresses its data, which cut a test page from 3.8 MB to about 220 KB. The portable snapshot still carries everything in one file.
- **On-demand details.** The panel shows tracked data immediately. The server limits supplemental lookups to two at a time and caches up to 60 responses for 15 minutes. A late response cannot replace the car you are now viewing. If the source fails, the original listing and its price history remain available.
- **Invite-only access.** [GitHub OAuth with PKCE](github.mjs) and [WebAuthn passkeys](auth.mjs) identify the same account. Permanent GitHub IDs protect invitations against username changes. The [account store](accounts.mjs) uses SQLite foreign keys to revoke sessions and passkeys when a member is removed. [Authenticator codes](codes.mjs) are an optional backup for a passkey. Each code works once, and every fifth wrong try in a row pauses code login for longer.
- **One page for browser and app.** The [app layout](public/app.css) only applies when the page is opened from a Home Screen. The [launch pictures](artwork.mjs) and the first frame inside the app follow the same rules, and an [iPhone test](tests/app-browser.mjs) compares them pixel by pixel. Alerts are encrypted for each phone and checked against the published RFC 8291 example.
- **Deployment checks.** Docker replacement tests preserved listing history, an active session and a working passkey. The [HTTP tests](server.test.mjs) exercise authentication, origin checks and coordinate privacy. [Browser tests](browser-test.mjs) cover filtering, saving and comparison at desktop and mobile widths. A [virtual authenticator](tests/auth-browser.mjs) exercises enrollment and sign-in across a server restart.

## Finding owner listings

The **Owners** queue holds leads until you check the title. **Verify title** records the check for everyone and saves the car to your account. You can undo it. Shared checks apply to the whole dashboard, while saves remain private. For listings with an unknown seller, open the car and choose **Mark as owner listing** once you verify ownership.

| Source | How it enters the dashboard |
| --- | --- |
| Facebook Marketplace | Hourly [CarSearch.Pro](https://carsearch.pro/) index searches by make and price band. Seller type is unknown by default. |
| PrivateAuto, Autotrader, Cars.com, CarGurus, eBay Motors | Two index searches rotate each hour. PrivateAuto results go to Owners. Other results go to Unreviewed unless flagged. Auction bids and detected title brands are excluded. |
| Craigslist and Autotrader alerts | Optional [forwarding webhook](DOKPLOY.md#optional-email-alerts) for direct listing links. [Set up saved-search alerts](https://www.craigslist.org/about/help/account/features/alerts) or use **Owners → Paste alert** to add a whole list at once. It reads any text with a price, mileage and city next to each link, including an answer from a chat assistant, and keeps the VIN when there is one. Craigslist leaves the mileage out of its alerts, so those cars wait under **Owners → Email alerts** until you type it in. Open tracking redirects separately. The app never connects to your mailbox. |
| MarketCheck | Optional [private-party lookup](https://docs.marketcheck.com/docs/api/cars/inventory/private-party-search) loads up to three pages per search within a shared monthly limit. Results and checks disappear when you close the dialog. See [setup and privacy](DOKPLOY.md#optional-marketcheck-search). |
| OfferUp, ClubLexus, MyG37, CarMax, Carvana, CARFAX | Direct listing links via **Add listing**, **Paste alert** or the webhook. A CARFAX link fills in the year, model, trim and engine from its VIN, or opens the car if it is already tracked. CARFAX asks automated visitors to stay off its car pages, so the app never reads them. Search links also include AutoTempest. |
| Dealership websites | Public inventory pages from seven local dealerships and four Acura, Lexus and Infiniti dealers, chosen because their rules allow it. Unconfirmed titles wait for review. |
| TrueCar | Direct dealer search results with reported clean titles. Matching VINs link to other offers and share titles, specs and history warnings. |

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
| `npm run test:browser` | Check the built snapshot, an isolated authenticated server and the iPhone app in Chromium. |
| `npm run artwork` | Draw the app icon and launch pictures again after changing the logo or the home page photo. |
| `npm run refresh` | Run a single collection cycle without the hourly scheduler. |

For continuous operation, see the [Docker Compose and Dokploy guide](DOKPLOY.md) for persistent storage, HTTPS and access control.

## Coverage and limits

Automatic searches have bounded page counts. Sources can block requests or change their layouts. The reliability notes cover known issues for the models tracked here and are not a complete list, so an inspection still matters. The [regional lookup table](cities.json) includes city centers from the [US Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and public listing areas. The Marketplace index can lag or omit ads. The panel labels factory specs for reviewed models. A missing trim or engine can come from an explicit label in the ad title. Fields without a source stay marked **Not listed**. Dealer history, title claims and manually reviewed notes may disagree. The score measures fit for the configured preferences. Verify the VIN, service records and total price before making an offer.
