# Deploy Car Finder on Dokploy

Use one Docker Compose service with the repository root as its build context. The same container serves the dashboard and runs the hourly checks. A named volume keeps the history when you redeploy.

## Setup

1. Create a **Docker Compose** resource in Dokploy. Connect the Git repository containing this folder's contents and select branch `main`. Set the compose path to `./docker-compose.yml`. The Compose build runs on the server. Swarm Stack mode does not support this build step.
2. In **Environment**, set the two values below. Use your own HTTPS address and a unique random password. You can generate a password with `openssl rand -hex 24`. Keep secrets out of Git.
3. In **Settings → Networking → Domains**, add the same hostname, choose **car-finder**, set the path to `/` and container port to **8426**, and enable HTTPS. Point the hostname at the Dokploy server and enable a certificate. Dokploy handles routing. The app speaks HTTP inside Docker.
4. Deploy. Open the HTTPS URL and sign in as **carfinder** with the password you set. The first check starts automatically. Give it a few minutes and check the source timestamps under **Sources, ranking and refresh**.

```dotenv
CAR_FINDER_ORIGIN=https://cars.example.com
CAR_FINDER_PASSWORD=replace-with-a-unique-secret
```

Use a dedicated hostname. The app uses root-relative routes. The origin includes the scheme and any custom public port. Omit the internal port and any URL path. A blank origin only permits localhost hostnames. A blank password turns off sign-in, so only leave it blank behind another access control. Health checks at `/healthz` require no credentials and return only a success flag.

[Dokploy Compose configuration](https://docs.dokploy.com/docs/core/docker-compose) covers Git sources and environment variables. [Dokploy domain routing](https://docs.dokploy.com/docs/core/docker-compose/domains) explains how the proxy settings are applied.

## Private search settings

Set `CAR_FINDER_CENTER` in Dokploy’s Environment panel to a comma-separated latitude and longitude. Leave it empty to use the default public city center. The setting changes distance calculations within the supported market. Source queries and the city lookup table are regional. Choose a public landmark for shared installations, since several displayed distances could reveal the search center. Restart the service after changing it. Cached results can keep earlier distances until their sources refresh.

For a local installation, export the same variable before starting Node or use an ignored `location.local.json` file with a `center` array of two numbers. The environment takes precedence. Keep local settings and history archives private.

## Optional MarketCheck search

1. Create a [free MarketCheck account](https://developers.marketcheck.com/pricing) and check your plan’s limits. Use the free plan if you want to avoid paid usage.
2. Set `MARKETCHECK_API_KEY` in the Dokploy environment and redeploy. Keep the dashboard password enabled for internet access. For a local installation, set the variable in the environment of the running Node service. A Git checkout needs no key to run the regular tracker.
3. Open **Owners → Check MarketCheck**. The button requests a single page of up to 50 private-party listings. The server limits this lookup to once per minute. The hourly scheduler never calls this API.

The server sends a search point rounded to one decimal place, a slightly wider radius and the vehicle filters to MarketCheck. It reapplies the 60-mile limit locally using listing coordinates or city centers. The key stays on the server. Listings without a usable link, location, price or mileage are skipped.

The [MarketCheck terms](https://developers.marketcheck.com/terms) limit caching. These results do not enter the price history, saved ads, local storage, or HTML snapshot. Closing the dialog clears them. Owner leads from other sources follow the regular review workflow.

## Operation

- Keep **one replica**. The scheduler and the JSON files assume a single writer. No cron job, database or additional Playwright service is necessary.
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
- For a local browser preview, run `docker compose run --rm -p 127.0.0.1:8426:8426 car-finder` with the Compose service and local tracker stopped, then open <http://127.0.0.1:8426/>. Use one instance per volume.
- **403** usually indicates a mismatch between the domain and `CAR_FINDER_ORIGIN`. Verify HTTPS and the hostname, then redeploy. **401** requires username `carfinder` and the configured password. For a proxy error, confirm the service, port **8426**, domain and container health.
- A volume mounted manually must allow the `node` user to write to `/data`. The included named volume inherits the correct permissions on first use.
