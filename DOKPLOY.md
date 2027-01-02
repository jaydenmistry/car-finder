# Deploy Car Finder on Dokploy

Use one Docker Compose service with the repository root as its build context. The same container serves the dashboard and runs the hourly checks. A named volume keeps the history when you redeploy.

## Setup

1. In Dokploy, create a **Docker Compose** resource from branch `main` with path `./docker-compose.yml`. Use the project root as build context. An existing installation can reuse its project and volume.
2. In **Settings → Networking → Domains**, choose **car-finder**, path `/`, container port **8426** and HTTPS. Use a dedicated hostname with a valid certificate. Dokploy terminates TLS. Keep the host header intact.
3. [Register a GitHub OAuth app](https://github.com/settings/applications/new). Use the public origin for **Homepage URL** and the same origin followed by `/auth/github/callback` for **Authorization callback URL**. For the example below, the callback is `https://cars.example.com/auth/github/callback`. Generate a client secret. Device flow and repository permissions are unnecessary.
4. In Dokploy **Environment**, replace the example values below. Find the owner's numeric GitHub ID with `gh api user --jq .id` while signed in as that user. Keep any existing `MARKETCHECK_API_KEY` and `CAR_FINDER_CENTER` settings. Remove any old Basic Auth settings when upgrading.
5. Deploy, then use **Log in → Continue with GitHub** or create the first passkey below. The first scan starts automatically. Allow a few minutes and check **Sources, ranking and refresh** on the dashboard.

```dotenv
CAR_FINDER_ORIGIN=https://cars.example.com
CAR_FINDER_OWNER_ID=123456
GITHUB_CLIENT_ID=replace-with-oauth-client-id
GITHUB_CLIENT_SECRET=replace-with-oauth-client-secret
```

Use the public origin with no path or internal port. GitHub credentials can be left blank for initial passkey setup. GitHub login and invitations become available when both credentials are set. Without an owner ID, login stays locked. The first configured ID is pinned in the volume. A later change to that ID stops startup to protect existing accounts.

[GitHub OAuth registration](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) covers the form. [Dokploy Compose configuration](https://docs.dokploy.com/docs/core/docker-compose) and [domain routing](https://docs.dokploy.com/docs/core/docker-compose/domains) cover the proxy and build settings.

## First passkey without GitHub login

Open a terminal in the **running car-finder container** from Dokploy. Run this command in `/app`.

```sh
node setup.mjs
```

Open the entire private URL, including the fragment after `#`, on the device you want to use. Choose a name and press **Create passkey**. Complete the device prompt. This single-use link grants owner enrollment for 15 minutes. Generating a replacement invalidates the previous link. Keep it out of screenshots, chat and tickets. Anyone with terminal access can issue a link.

The GitHub ID and this passkey belong to the same owner account. The optional `CAR_FINDER_OWNER_NAME` changes the name shown in Car Finder and on new passkeys. Access stays tied to the numeric GitHub ID. The server checks a passkey signature and requires device verification. Use a stable public hostname because the passkey is tied to that domain. A localhost passkey is separate. The homepage and `/healthz` are public. The dashboard, data, status, refresh and owner search require a session.

## Access and recovery

- **Add a person** under **Account → Manage access**. Enter a GitHub username and choose **Grant access**. Car Finder looks up the permanent account ID. Share the normal homepage URL privately. The guest signs in with GitHub first, then can add a personal passkey under **Account**. No invitation email is sent.
- **Members** share all listings, title checks, refresh controls and MarketCheck quota. Saves and manual ads belong to each account and follow it to every device. Saves already in a browser are added to the account at the next login. A copy stays in that browser after logout, so use separate browser profiles on a shared device.
- **Log in with a code** when your passkey isn't with you. Open **Account → Code login**, scan the QR code with an authenticator app and enter the code it shows. The login window then offers **Use an authenticator code**, which asks for your account name and the current code. Five wrong codes in a row pause code login for 15 minutes. The pause doubles after every further five, up to a day. Passkeys and GitHub keep working during a pause. Turning code login off ends the other sessions it opened.
- **Remove** a member to revoke their sessions, passkeys and codes immediately. Re-adding the person creates a new account. Removing a single passkey ends sessions created by it. Your device may retain its copy.
- **Sessions** last seven days in a browser. The iPhone app stays logged in for 30 days after each use. Use **Account → Log out** to end the current session sooner. Changes to access, passkeys or codes require signing in within the last 15 minutes.
- **Lost the owner passkey?** Log in with a code or the linked GitHub account and add a replacement. If you cannot use either, run `node setup.mjs --recover` in the container. Completing that enrollment replaces all owner passkeys, turns off the owner's code login and ends all prior owner sessions. Members keep their access.
- **Back up** the existing `car-data` volume with the service stopped. It now contains `/data/auth.sqlite` with accounts, public credentials, authenticator keys, session hashes, shared reviews, saved cars, forwarded listings, sent alerts, the phones that receive them and usage counts. Keep it private, because an authenticator key can generate login codes. The price-history archive below intentionally excludes accounts.

## iPhone app

1. Open your Car Finder address in Safari or Chrome, tap **Share** and choose **Add to Home Screen**. Leave **Open as Web App** on if your iPhone shows it.
2. Open the new icon and log in. The app keeps its own login, separate from the browser. A passkey from your Apple account works in both.
3. Tap **Turn on** when the app offers alerts, or use **Account → Alerts on this iPhone** later. A first alert confirms that it works.

Alerts cover new matches, price drops of $100 or more and saved cars that disappear. Tapping one opens that car. They need iOS 16.4 or later and no setup on the server, which creates its own signing key on the first use. Apple delivers them, so keep outbound HTTPS to `web.push.apple.com` available. When more than three things happen at once, the phone gets one summary.

An iPhone reads the icon, the launch picture and the status bar color only when you add the app. If an update changes one of them, remove the icon and add it again. Logging out removes the saved list and turns off alerts on that phone.

## Private search settings

Set `CAR_FINDER_CENTER` in Dokploy’s Environment panel to a comma-separated latitude and longitude. Leave it empty to use the default public city center. The setting changes distance calculations within the supported market. Source queries and the city lookup table are regional. Choose a public landmark for shared installations, since several displayed distances could reveal the search center. Restart the service after changing it. Cached results can keep earlier distances until their sources refresh.

For a local installation, export the same variable before starting Node or use an ignored `location.local.json` file with a `center` array of two numbers. The environment takes precedence. Keep local settings and history archives private.

## Optional MarketCheck search

1. Create a [free MarketCheck account](https://developers.marketcheck.com/pricing) and check your plan’s limits. Use the free plan if you want to avoid paid usage.
2. Set `MARKETCHECK_API_KEY` in the Dokploy environment and redeploy. Only invite people you trust to use this quota. For a local installation, set the variable in the environment of the running Node service. A Git checkout needs no key to run the regular tracker.
3. Open **Owners → Check MarketCheck**. Each click loads up to three pages of 50 private-party listings. The server deduplicates by VIN or URL, stops at the last page, and limits searches to once per minute. The hourly scheduler never calls this API.

The app reserves one request per attempted page, including failed requests. Set `MARKETCHECK_MONTHLY_LIMIT` to your preferred cap (default 500, zero to disable requests). The counter is shared by all users and resets at the start of each UTC month. It tracks this installation only. Verify the provider allowance and usage separately. If a later page fails, earlier results remain visible.

The server sends a search point rounded to one decimal place, a slightly wider radius and the vehicle filters to MarketCheck. It reapplies the 60-mile limit locally using listing coordinates or city centers. The key stays on the server. Listings without a usable link, location, price or mileage are skipped.

The [MarketCheck terms](https://developers.marketcheck.com/terms) limit caching. These results do not enter the price history, saved ads, local storage, or HTML snapshot. Closing the dialog clears them. Owner leads from other sources follow the regular review workflow.

## Optional Discord alerts

Car Finder can post to a Discord channel when a new car qualifies, when a tracked price drops by $100 or more and when a saved car disappears. The phone app then delivers it as a notification.

1. In Discord on a computer, open a private server you own. Create a text channel such as **car-alerts** and keep it private, since messages show listings and approximate distances.
2. Open **Server Settings → Integrations → Webhooks → New Webhook**. Pick the channel, save, and choose **Copy Webhook URL**.
3. In Dokploy **Environment**, add `DISCORD_WEBHOOK_URL` with that link and redeploy. Anyone with the link can post to the channel, so treat it like a password. If it leaks, delete the webhook and create another.
4. A message that starts with **Car Finder is connected** arrives within a minute if the volume already holds a scan, or after the first scan on a new installation.
5. For a notification on every message, open the channel in the Discord phone app and set its notifications to **All Messages**.

Each car links back to the dashboard. Select the **Updated** time on the dashboard to see whether the last message went out. A failed message is retried after the next scan. Cars a source already listed when tracking began stay quiet.

## Optional email alerts

Forwarding saves you the work of copying new ads from Craigslist or Autotrader emails. Your mail service sends just the chosen alerts to Car Finder. The app needs no mailbox password. You can skip forwarding entirely and use **Owners → Paste alert**, which adds every car in a pasted list that has a price, mileage and city next to its link.

1. Generate a private token with `openssl rand -hex 32`. Set `CAR_FINDER_ALERT_TOKEN` in Dokploy and redeploy. Leave it empty to disable the endpoint. Tokens shorter than 32 characters are rejected.
2. Use an inbound email service that can send an authenticated HTTPS POST. The destination is `/hooks/alerts` on your Car Finder origin. Set `Authorization: Bearer <token>`. Keep the token out of URLs and source control.
3. Forward only saved searches to this destination. Send the original email with `Content-Type: message/rfc822` and the app reads it. Services that parse email themselves can send JSON with a field named `text` or `html`, or a structured `listings` array like the example below. The response reports the counts `received` and `complete`. A successful request with zero matches usually means the email contains tracking redirects. Open the original ads in your browser and copy the final links.
4. Check **Owners → Email alerts** after the next dashboard poll. Complete ads with a recognized local city, year, make, price and mileage appear under **Private owners** or **Unreviewed**. Craigslist alerts never include the mileage, so those cars wait there until you open the ad and type it in. **Skip** hides the ones you don't want, even when a later alert repeats them. A car whose owner posts it again under a new link is listed once. The app can't tell when a Craigslist ad is taken down, so use **Remove car** in its details. Verify the seller, price and title before sharing a review.

```json
{
  "listings": [{
    "url": "https://www.autotrader.com/cars-for-sale/vehicle/123456789",
    "name": "2017 Lexus IS 350 F Sport",
    "city": "Atlanta",
    "price": 14500,
    "miles": 91000,
    "owner": true
  }]
}
```

For Cloudflare, create a separate [Email Worker](https://developers.cloudflare.com/email-routing/email-workers/runtime-api/), choose **Edit code** and paste the [sample handler](examples/cloudflare-email-worker.js). It has no dependencies. Then open **Settings → Variables and Secrets**, add these and deploy:

| Name | Type | Value |
| --- | --- | --- |
| `CAR_FINDER_ORIGIN` | Text | The HTTPS address of your dashboard |
| `FORWARD_TO` | Text | Your own inbox. It has to be a verified destination in Email Routing and can't be the alert address itself. |
| `ALLOWED_SENDERS` | Text | Senders whose ads are imported, separated by commas. An entry such as `@alerts.craigslist.org` covers every address there, which Craigslist needs because each saved search sends from its own. |
| `CAR_FINDER_ALERT_TOKEN` | Secret | The same token as in Dokploy |

Route a dedicated alert address to that Worker. Every email still reaches your inbox, and only allowed senders are imported. The Worker logs one line per email that starts with `Car Finder:` and says what happened. Treat incoming ads as unverified.

The webhook accepts an email of up to 1 MB or 64 KiB of JSON, with up to 50 distinct supported direct links per request. It never follows email links. Only selected listing fields are written to SQLite. Alerts are shared with all members and retained for up to 30 days, capped at 500 ads. Shared checks stay attached to the VIN or listing URL after an alert expires. A VIN that came with an ad, or that someone added to it, stays with the listing URL, so a later alert without one doesn't remove it. Token rotation requires updating both endpoints.

## Operation

- Keep **one replica**. The scheduler and the JSON files assume a single writer. SQLite runs inside Node. No separate database server, cron job or Playwright service is necessary.
- The image installs the locked Playwright version and its Chromium headless shell. The container runs as the Node user with a read-only root filesystem, temporary browser storage and a writable `/data` volume. Keep outbound HTTPS available to the listing sites. A healthy process can still have blocked or failed searches. Check the dashboard and container logs.
- Compose manages the **car-data** named volume. Keep the project and volume name stable. Back it up before moving servers or deleting the service. Removing the volume erases history. A fresh volume establishes a new baseline. Your computer's data is excluded from the Docker build.
- The hosted instance runs independently of your computer. The existing local service will continue checking until stopped. Once the hosted instance is working, you can stop the local copy with `systemctl --user disable --now car-finder.service`.
- Saved cars and manually entered ads live in the account on the hosted database. An offline snapshot keeps its own in the browser.

## Optional transfer of local price history

Skip this section to start fresh. While the local tracker is idle, run the following in the local project directory. The archive contains the three runtime files needed to resume the listing history.

```sh
tar -czf car-history.tar.gz feed.json dealers.json tracking.json
```

Transfer the archive privately to the Dokploy host. After the first deployment, stop the hosted service and back up its volume. Identify the exact volume mounted at `/data` in Dokploy or with `docker volume ls`. Run the following on that host, replacing the volume name. The import **replaces** the three files, so use it only when the local history should take precedence.

```sh
volume='actual-project-name_car-data'
docker volume inspect "$volume" >/dev/null &&
  docker run --rm -i --user node -v "$volume:/data" node:24-bookworm-slim \
    tar -C /data -xzf - feed.json dealers.json tracking.json < car-history.tar.gz
```

Start the hosted service. It regenerates the dashboard and resumes hourly tracking from the imported timestamps. Future deployments reuse the volume.

## Checks and troubleshooting

- Run `docker compose config --quiet` and `docker compose build` to validate and build locally. Then run `docker compose up -d --wait` and `docker compose logs -f car-finder` to watch the first check. The Compose file exposes the service to the proxy network without publishing a host port.
- For a local Docker preview use a separate project and volume. Set `CAR_FINDER_ORIGIN=http://localhost:8426` and a numeric owner ID. With port 8426 free, run `docker compose -p car-preview run --rm --name car-preview -p 127.0.0.1:8426:8426 car-finder`. In another terminal run `docker exec car-preview node setup.mjs` and open the private link.
- **403** usually indicates a mismatch between the domain and `CAR_FINDER_ORIGIN`. Verify HTTPS and the hostname, then redeploy. **401** means a login session is missing or expired. For a proxy error, confirm the service, port **8426**, domain and container health.
- A volume mounted manually must allow the `node` user to write to `/data`. The included named volume inherits the correct permissions on first use.
