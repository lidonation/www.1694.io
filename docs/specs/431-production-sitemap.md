# Production sitemap contract (#431)

Target: `release/2.0.0`. Source: approved Release SEO 0.4 ticket and the
canonical/indexability contract coordinated with #430 on 1 December 2026.
No live configuration changes or search-engine submission are authorized.

## Requirements

Revised by #818, which replaced the bounded on-request inventory with files the
queue builds.

- R1: Emit valid XML holding only canonical public URLs: an index of files, each
  within the protocol's 50,000 URLs. Home, About DReps and the default directory
  use all six locales; everything else is English only.
- R2: List every public DRep profile (Profile, Timeline, Votes, Delegators),
  governance action, budget proposal, group cycle, group and entity from
  anonymous public API lists. Automatic options have no Votes. Never read
  notes, workflow or session APIs.
- R3: Exclude malformed IDs, unpublished or private content, voters, facets and
  tracking parameters. Do not advertise unverified translations.
- R4: `lastmod` appears only on the index, as the time that file's list last
  changed. Never use generation, build or chain-sync times.
- R5: Serve only while the `sitemap` setting is on, Mainnet is configured and
  the request host matches the trusted HTTPS origin. Preview never advertises a
  sitemap. Do not change Cloudflare's training-bot controls.
- R6: A crawler request never builds anything. A failed or empty source keeps
  the last good files.
- R7: Every listed page answers 200 with its own canonical address and no
  noindex in its HTML or headers. The rollout check samples each file for this.

## Design and test cases

Fixtures prove the inventory, canonical DRep IDs, deduplication, automatic
options, privacy exclusions, file splitting, failed and empty sources, concurrent
saves, unchanged dates, production and Preview gates and XML escaping. Live edge
and destination checks are the maintainer's rollout step.

## Guidance provenance

Read root AGENTS.md, CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs,
release stack decisions, directory/profile route guards and metadata, next-intl
routing, Docker entrypoint, chart frontend envFrom and CI. The constitution and
`.claude/docs/specs` referenced by CLAUDE.md do not exist in this checkout; this
project-specific spec supplies the testable contract. No UI changes.
