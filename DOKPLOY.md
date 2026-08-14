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
- **Members** share all listings, refresh controls and MarketCheck quota. Saves, manual ads and title checks are separate per account, browser profile and origin. Existing saves on that origin migrate to the owner's browser storage on first login. Use separate browser profiles on a shared device. Local storage remains after logout.
- **Remove** a member to revoke their sessions and passkeys immediately. Re-adding the person creates a new account. Removing a single passkey ends sessions created by it. Your device may retain its copy.
- **Sessions** last seven days. Use **Account → Log out** to end the current session sooner. Changes to access or passkeys require signing in within the last 15 minutes.
- **Lost the owner passkey?** Use the linked GitHub account to add a replacement. If you cannot use GitHub either, run `node setup.mjs --recover` in the container. Completing that enrollment replaces all owner passkeys and ends all prior owner sessions. Members keep their access.
- **Back up** the existing `car-data` volume with the service stopped. It now contains `/data/auth.sqlite` with accounts, public credentials and session hashes. Keep it private. The price-history archive below intentionally excludes accounts.

## Private search settings

Set `CAR_FINDER_CENTER` in Dokploy’s Environment panel to a comma-separated latitude and longitude. Leave it empty to use the default public city center. The setting changes distance calculations within the supported market. Source queries and the city lookup table are regional. Choose a public landmark for shared installations, since several displayed distances could reveal the search center. Restart the service after changing it. Cached results can keep earlier distances until their sources refresh.

For a local installation, export the same variable before starting Node or use an ignored `location.local.json` file with a `center` array of two numbers. The environment takes precedence. Keep local settings and history archives private.

## Optional MarketCheck search

1. Create a [free MarketCheck account](https://developers.marketcheck.com/pricing) and check your plan’s limits. Use the free plan if you want to avoid paid usage.
2. Set `MARKETCHECK_API_KEY` in the Dokploy environment and redeploy. Only invite people you trust to use this quota. For a local installation, set the variable in the environment of the running Node service. A Git checkout needs no key to run the regular tracker.
3. Open **Owners → Check MarketCheck**. The button requests a single page of up to 50 private-party listings. The server limits this lookup to once per minute. The hourly scheduler never calls this API.

The server sends a search point rounded to one decimal place, a slightly wider radius and the vehicle filters to MarketCheck. It reapplies the 60-mile limit locally using listing coordinates or city centers. The key stays on the server. Listings without a usable link, location, price or mileage are skipped.

The [MarketCheck terms](https://developers.marketcheck.com/terms) limit caching. These results do not enter the price history, saved ads, local storage, or HTML snapshot. Closing the dialog clears them. Owner leads from other sources follow the regular review workflow.

## Operation

- Keep **one replica**. The scheduler and the JSON files assume a single writer. SQLite runs inside Node. No separate database server, cron job or Playwright service is necessary.
- The image installs the locked Playwright version and its Chromium headless shell. The container runs as the Node user with a read-only root filesystem, temporary browser storage and a writable `/data` volume. Keep outbound HTTPS available to the listing sites. A healthy process can still have blocked or failed searches. Check the dashboard and container logs.
- Compose manages the **car-data** named volume. Keep the project and volume name stable. Back it up before moving servers or deleting the service. Removing the volume erases history. A fresh volume establishes a new baseline. Your computer's data is excluded from the Docker build.
- The hosted instance runs independently of your computer. The existing local service will continue checking until stopped. Once the hosted instance is working, you can stop the local copy with `systemctl --user disable --now car-finder.service`.
- Browser bookmarks and manually entered ads are local to each origin. They stay with the original browser address.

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
