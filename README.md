# Car Finder

[Open the local dashboard](http://127.0.0.1:8426/) or [deploy with Docker Compose on Dokploy](DOKPLOY.md). It tracks Japanese cars within a 30-mile search radius. The local service updates the dashboard even when the browser is closed. Checks run wherever the service is installed. The host needs to stay online. No notifications, messages or offers are sent.

## Shopping

- **Shortlist** favors quick, well-equipped sedans. A 2020 Accord Touring 2.0T beats a similarly equipped 2016 Lexus at comparable mileage in the example tested. The Lexus can take the lead with substantially fewer miles. Newer years, mileage, trim, performance, Lexus, target price and available price comparisons all matter. The $15,000 preference is flexible up to $19,999 before taxes and fees.
- **New this week** shows listings first found by this tracker within seven days, excluding the starting inventory. It can include pre-existing listings from newly added searches. Check the original ad's date in the details.
- **Price drops** shows the difference between the two most recent distinct prices on the same ad if the latest change was a reduction in the past seven days. Each listing's details retain the starting ask and every observed change. Website-to-website differences do not count as drops.
- **Saved** compares prices and odometers against the first row. Change the sort to change the baseline. Bookmarks and manual entries are stored in this browser, separately for each site address. Use the same address each time.
- **Marketplace** contains the Dec 28, 2026 hand-reviewed Facebook leads. Prices update on matches in the index. **Unreviewed** holds new index results and pasted ads. Use **Search Facebook** for direct searches. Confirm your search area, radius and price in Facebook. Enter an item via **Add ad**. Manual entries and cards labeled snapshot only have no automated updates unless a matching item enters the feed.
- **Dealers** lists TrueCar ads with reported clean titles. **Check title**, **Other sites** and **Flagged** preserve review notes, including Craigslist alternatives and history discrepancies. **Missing** means an ad has dropped out of a search or a source has gone stale for 24 hours. This does not prove it sold. Missing listings are retained for 180 days after disappearance. If they return within that time, their price history resumes.
- **Seller questions** drafts a message to copy. Confirm the VIN, service history, unbranded title, mileage and total cash price. Get an independent inspection and ask for repair documentation, especially for higher-mileage cars. A clean title can coexist with accident damage. Sources can disagree.

## Monitoring

Once per hour the tracker reads the first batch of public results from [CarSearch.Pro](https://carsearch.pro/) filtered to Georgia Facebook ads by make. It also rotates through two of nine [TrueCar](https://www.truecar.com/) searches per check, cycling through each in about five hours. The dealer searches cover the Accord Touring and Sport, Lexus IS, GS and ES, Camry XSE, Avalon, TLX and Mazda6. The page polls for updates every 15 seconds. **Check now** starts a check and restarts the hourly interval. The last attempt and source timestamps appear in Eastern time. A failed search retains the prior data and displays a warning.

Coverage is partial. The Facebook index favors enthusiast cars. There is no direct Facebook login. Hypercars, Craigslist, individual VIN research and KBB figures from Dec 2026 are snapshots. CarSearch.Pro and TrueCar can omit listings or change their formats. The tracker reads one batch per search and only sees prices at check time. One vehicle may appear in separate ads.

Screens cover $3,000–$19,999 and 1,000–150,000 miles. The lower bounds help filter deposits and placeholders but can miss legitimate offers. The Facebook index also screens for suspicious title wording and a first-seen age of at most 30 days. Dealer cars with an available combined rating of 15 mpg or less are excluded. Mileage, fuel economy and prices are not independently verified. Distance uses straight-line miles from the search center to a listing pin or approximate city center, using local coordinates from the index plus nearby cities. Unrecognized dealer locations are skipped.

The shortlist requires a currently tracked sedan, reported clean title, a trim or performance match, at least 60 preference points and no known damage, modification flag, prior accident, high dealer price rating or other exclusion. Each card shows its scoring factors under **Price history & details**. The points measure preferences. They do not appraise a vehicle. KBB comparisons use late December 2026 national private-party values at typical mileage in good condition. The 2020 Q50 uses a local comparison on its card. Guide comparisons can overstate a discount, especially at high mileage.

## Local service

The local installation uses a systemd user service. It listens only on this machine at port 8426.

```sh
systemctl --user status car-finder.service
journalctl --user -u car-finder.service -n 25
systemctl --user disable --now car-finder.service
systemctl --user enable --now car-finder.service
```

To run on another computer with Node 20 or newer, enter this folder and install dependencies. Chromium also needs its standard operating system libraries on Linux.

```sh
npm ci
npx playwright install chromium
npm start
```

For a systemd user service on Linux, use `./install-watch.sh` instead of running the foreground server. On a fresh checkout, the initial run creates a baseline. A copy of **index.html** works as a standalone snapshot. It cannot run scheduled searches. Remote photos and ad links require internet access.

## Development

`npm run refresh` performs one check. `npm run build` rebuilds the static snapshot from local files. `npm test` checks tracking, screening, scoring and source parsing. `npm run test:browser` checks the built snapshot. Set `TEST_URL=http://127.0.0.1:8426/` to exercise the live service.

**review.json** and **photos/** hold reviewed examples. **feed.json**, **dealers.json** and **tracking.json** hold live state and are excluded from Git. Back them up together to retain monitoring history. Manual ads and bookmarks remain in browser storage. Restart the service after editing server modules.
