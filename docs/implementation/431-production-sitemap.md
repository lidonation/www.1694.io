# Production sitemap (#431, #818)

The queue (`queue-backend/src/sitemap`) builds the sitemap hourly, and once at
start-up, from the backend's public API (`OG_SOURCE_API_URL`), one request at a
time. It saves the address lists in `sitemap_files`; a failed or empty run keeps
the previous ones. The website only serves the saved copy: `/sitemap.xml` is an
index of `/sitemaps/<section>-<n>.xml`, at most 50,000 addresses each.

Listed: fixed public pages, DRep profiles and their public tabs, governance
actions, budget proposals, groups and entities. Never listed: voter, account,
editing and note pages.

## Rollout

1. Deploy (the migration creates `sitemap_files`) and check the `sitemap` queue
   job succeeded.
2. Turn on the `sitemap` setting on Mainnet (`SITEMAP_ENABLED`).
3. Run `ci/check-production-sitemap.py --baseline-robots <file saved before>`.
