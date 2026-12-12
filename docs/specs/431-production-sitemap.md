# Production sitemap contract (#431)

Target: `release/2.0.0`. Source: approved Release SEO 0.4 ticket and the
canonical/indexability contract coordinated with #430 on 1 December 2026.
No live configuration changes or search-engine submission are authorized.

## Requirements

- R1: Emit valid bounded XML containing canonical public URLs only. Home,
  About DReps and the default directory use all six supported locales; CIP is
  English only. Directory pagination represents actual returned pages.
- R2: Discover real DRep IDs through anonymous public directory data, then
  confirm each against the public voter lookup used by the profile renderer.
  Include English profile, Timeline, Votes and Delegators, excluding Notes.
  Automatic options have no Votes. Never read notes, workflow or session APIs.
- R3: Exclude malformed/unknown IDs, unpublished/private content, placeholders,
  proposals/voters without approved policy, facets and tracking parameters.
  Do not advertise unverified translations of authored profile content.
- R4: Omit lastmod when there is no trustworthy content modification timestamp.
  Do not use generation, build or chain-sync times.
- R5: Serve only when SITEMAP_ENABLED=true, mainnet is configured, and the preserved request
  Host matches the trusted canonical host (HTTPS via the gateway). Preview never advertises a sitemap.
  Add a Sitemap line through the application's robots endpoint without changing
  Cloudflare's managed training-bot controls.
- R6: Document coverage, bounds, privacy and deployment verification. Live
  direct-200/canonical/robots acceptance remains a rollout gate, not a local claim.

## Design and test cases

Use existing directory/profile parsers and anonymous readers, not a second API.
Derive the trusted origin from the shared canonical metadata contract; #430 adds
SITE_ORIGIN validation there (`publicOrigin()`). #430 is on `release/2.0.0`; enable
only in a release that also deploys it.
Inventory bounds: first two default directory pages (24 rows each), at most 48
DReps, four eligible English tabs each, 12 localized directory pages and 13
editorial URLs: at most 217 URLs, below one sitemap's limits. This is deliberately
a bounded subset, not a claim of exhaustive coverage. No sitemap index is needed.
Cache only the completed public inventory for an hour; no session/request headers
are forwarded. Failed directory reads fail the generation; failed profile lookups fail generation; mismatched
identities and confirmed 404s omit those profiles. A later successful generation refreshes it.

Fixtures must prove exact URL inventory, XML parsing, page-count consistency,
identity matching, aliases/deduplication, automatic options, privacy exclusions,
production/Preview gates, no invented dates, XML escaping and failure status.
Tests precede implementation. Live edge and destination verification is documented
for the maintainer after deployment, without triggering deployment here.

## Guidance provenance

Read root AGENTS.md, CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs,
release stack decisions, directory/profile route guards and metadata, next-intl
routing, Docker entrypoint, chart frontend envFrom and CI. The constitution and
`.claude/docs/specs` referenced by CLAUDE.md do not exist in this checkout; this
project-specific spec supplies the testable contract. No UI changes.
