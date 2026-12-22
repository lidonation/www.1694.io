# Production sitemap operation (#431)

## Release contract

The [implementation spec](../specs/431-production-sitemap.md) defines the inventory.
The canonical metadata policy from [!734](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/734) (#430) is on `release/2.0.0`.
The sitemap takes its origin from that helper's `publicOrigin()`, not a second
hard-coded host. Home is `/en`, never `/en/`. No query/facet is guessed eligible.

`GET /sitemap.xml` builds a bounded public inventory on demand. A completed
inventory is cached for one hour by Next, with concurrent cold requests collapsed
per process. The HTTP XML cache is five minutes. Next may serve a last-good
inventory while revalidating. A cold generation failure returns 503 + Retry-After,
never a successful empty file. After a confirmed deletion, a cached URL may remain
until regeneration; this is a discovery snapshot, not an authorization system.

Coverage is intentionally partial: Home/About in six locales, the English CIP,
Constitution, Sitemap (#817), on-chain, off-chain and survey list pages, the English
entity and MBO directories with their published profiles, first two *real* default DRep directory pages in six locales, and up to 48 public
DRep identities with English Profile/Timeline/Votes/Delegators. Automatic options
have no Votes. At most 224 of these URLs are fixed or DRep pages; published entity and
group profiles add to them. The checker accepts up to 5,000: one XML sitemap, no index needed. Increasing this
bound requires measuring public API latency and reviewing discovery completeness.
Profiles are confirmed by the same anonymous public voter lookup used by rendering;
malformed IDs, mismatched records and confirmed 404s are excluded. Changing counts
or malformed/empty nonfinal directory pages fail generation. Normal page 1 may be
empty when the public directory itself has zero records.

No Notes, unpublished content, profile editor, session-bound data, proposal/voter
routes without an approved indexability policy, placeholders, sorting/filtering or
tracking URLs are read or emitted. Requests carry no authentication, cookies,
wallet identity or incoming headers. Profile authored text is not advertised as
translated. Sitemap language alternates are deliberately omitted: eligible localized
static/directory URLs are individually discoverable, and #430 owns their HTTP/HTML
alternates. No trustworthy modification timestamp is available for this mixed
inventory, so lastmod is absent, rather than build/sync timestamps being invented.

## Configuration and human rollout

The chart already supplies the frontend's environment through its generated/global
Secrets (`chart/templates/deployment.frontend.yaml`, `envFrom`); no extra Helm env
entry is added to override that source. A maintainer configures these values through
the existing deployment environment, not this implementation run:

```text
SITEMAP_ENABLED=true
NEXT_PUBLIC_NETWORK_ID=1
SITE_ORIGIN=https://www.1694.io
```

Keep `SITEMAP_ENABLED` unset/false in Preview and non-mainnet environments. The
request must also carry the configured Host and HTTPS protocol (preserved Host and
`X-Forwarded-Proto: https` behind the existing gateway). The gateway must overwrite
forwarded headers. The gate uses these only to compare against trusted configuration;
it never builds canonical URLs from them. #430 requires consistent SITE_ORIGIN at
build/runtime for static metadata; the default production www origin is unchanged.
Use the normal release promotion process and existing manual `app-preview` and
`production` CI jobs; neither was triggered here. Enable only in a release that
also deploys #430.

Before deployment, capture the **public edge** controls (not the origin alone):

```sh
curl --fail --max-time 20 https://www.1694.io/robots.txt > /tmp/1694-robots-before.txt
```

The app's `/robots.txt` adds exactly one production Sitemap reference when enabled.
It preserves wildcard Allow and does not replicate, delete or change Cloudflare's
managed content signals/training-bot groups. A GET observed before implementation
on 1 December 2026 showed Cloudflare managed Allow plus training-bot Disallow rules
and no Sitemap reference. This observation is not post-deployment acceptance.

After deployment and enabling only production, run from a machine with Python 3:

```sh
python3 ci/check-production-sitemap.py \
  --origin https://www.1694.io \
  --baseline-robots /tmp/1694-robots-before.txt
```

The checker fetches the deployed XML and edge robots, preserves the baseline's
ordered directive stream, then checks **every** included destination with four
bounded anonymous HTTP reads at a time: direct 200 (no redirect following), exactly
one matching canonical, no robots meta/header noindex. It rejects foreign hosts,
private/unapproved routes, duplicates, malformed/unbounded XML, and invented facets.
It reads at most 4 MiB per response, times out after 20 seconds, and submits nothing.
Do not treat a partial/failed checker run as acceptance. If a network/Cloudflare
challenge blocks it, inspect with a permitted human browser rather than bypassing it.
Confirm Preview `/sitemap.xml` remains 404/noindex and Preview robots has **no**
Sitemap line. Inspect raw robots after Cloudflare processing: if the edge replaces
rather than appends origin robots, leave this disabled until the owner arranges the
Sitemap line through an approved edge change. Do not weaken training controls.

Record the deployed SHA, XML count, checker output and edge robots evidence at
rollout. Purge any old edge `/robots.txt` or sitemap caches through the normal ops
process if necessary; this implementation does not change live Cloudflare settings.
Do not submit Preview sitemaps. Search-console submission, if desired, is performed
by a human only after the production checks pass.

## Local verification

```sh
pnpm --dir frontend exec vitest run src/tests/lib/sitemap.test.ts src/tests/lib/sitemapRoutes.test.ts src/tests/lib/sitemapInventory.test.ts
python3 ci/tests/sitemap-check.test.py
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend build
```

The fixtures prove inventory/privacy/identity/XML/production gates and checker
rejections, not a claim that the current live deployment runs this branch. Existing
frontend route middleware already excludes `.xml`/`.txt`, so neither endpoint goes
through the localized bootstrap. A production-server smoke check additionally tests
the actual proxy-header shape and unlocalized endpoint behavior.

The checker fixture suite also runs in the existing automatic `test_shared_gateway`
CI job. Remote CI was not checked during implementation.
