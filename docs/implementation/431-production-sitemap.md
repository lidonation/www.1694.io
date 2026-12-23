# Production sitemap (#431, #818)

The queue (`queue-backend/src/sitemap`) builds the sitemap hourly, and once at
start-up, from the backend's public API (`OG_SOURCE_API_URL`), one request at a
time. It saves the address lists in `sitemap_files`. A failed run, a missing
page or an empty source list keeps the previous files and logs an error. The
website only serves the saved copy: `/sitemap.xml` is an index of
`/sitemaps/<section>-<n>.xml`, at most 10,000 addresses each. An index entry's
`lastmod` is when that file's list last changed, not when the job last ran.

Listed, always by canonical address: fixed public pages, DRep profiles (retired
ones and the two automatic options included) under their CIP-105 ID with their
public tabs, governance actions, budget proposals and each group's cycle list,
groups and entities. Never listed: voter, account, editing and note pages.

The [spec](../specs/431-production-sitemap.md) holds the rules.

## Rollout

The files answer only on Mainnet (`NEXT_PUBLIC_NETWORK_ID=1`), over HTTPS, on
the `SITE_ORIGIN` host. Preview stays 404, whatever the setting says.

1. Save the public robots file:
   `curl --fail --max-time 20 https://www.1694.io/robots.txt > /tmp/1694-robots-before.txt`
2. Deploy (the migration creates `sitemap_files`) and check on the queue
   dashboard that the `sitemap` queue job succeeded.
3. Turn on the `sitemap` setting on Mainnet: `frontend.sitemapEnabled: true` in
   `chart/values.prod.yaml`, which sets `SITEMAP_ENABLED` on the website. A
   published App settings revision that names `sitemap` wins over it.
4. Run the check:
   `python3 ci/check-production-sitemap.py --baseline-robots /tmp/1694-robots-before.txt`.
   It reads every sitemap file, then up to 50 pages from each, and compares the
   robots file with the saved one.

If Cloudflare replaces the robots file instead of adding to it, turn the setting
off until the owner arranges the `Sitemap` line at the edge. Do not weaken the
training-bot rules. A person submits the sitemap to search engines, after the
check passes.
