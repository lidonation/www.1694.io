# Directory recovery states (#296)

Started: 2026-11-28T09:52:50Z. Target: release/2.0.0.

## Contract and requirements

- R1 First load: existing title/toolbar/figures remain; shaped row placeholders, a Loading DReps status.
- R2 Paging: previous rows disappear immediately; Loading page N until the requested response arrives.
- R3 Valid empty results: no-matches panel names the query; Clear filters resets discovery URL state.
- R4 Unavailable list: readable error panel, retained URL, Try again refetches the same query.
- R5 Stale data: retain rows, source and stale badge, sentence, last update/epoch, Check again.
- R6 Names: unavailable means Name not loaded and dash avatar; none or loaded without a name means No name provided. Page warning at >= half (including odd page sizes), never on empty pages.
- R7 SEO: preserve known server rows during hydration, distinguish empty 200 from upstream failure; dynamic server requests remain no-store, failure HTML explicitly unavailable rather than a fabricated zero.
- R8 Existing responsive table/cards, focus, toolbar, figures and shared feedback components stay functional.

Existing API contract from #289: top-level updatedAt, epoch, chainEpoch; per-row metadataStatus. No new API fields. The existing isMetricsStale function and its two METRICS_STALE_* constants remain the single freshness rule for home and directory. Missing/invalid provenance is conservatively not current. The query hook will add isDRepsFetching and refetchDReps without removing existing fields. A failed background refresh retains rows but explicitly warns that the latest data could not be checked.

## Sources and decisions

Read #296 and its linked implementation/design issues (#253, #263, #289, #294, #239) and comments; specs 05 sections 7/7.1/15; CONTRIBUTING, README, frontend README, AGENTS and CLAUDE; current feedback primitives, metrics freshness, list SSR and browser harness. The referenced .claude/docs constitution/spec directory is absent; the maintained docs/specs/ui-ux specification governs this work. Current project design tokens and existing components are authoritative, not a new aesthetic.

Translation keys will use English fallbacks across catalogs as in neighboring directory changes; native-speaker/community review belongs to #299. No backend/indexer changes or profile redesign. Clear filters resets search, filters and page, preserves sort and unrelated parameters, matching the toolbar's discovery reset. SSR keeps the existing dynamic no-store HTTP 200 recovery document (not a 404); API failures remain non-success upstream and are rendered as unavailable. No page response caching of failures.

Manual CI deployment jobs preview and production are human-only and untouched. Routine release deployment is shared with other release MRs, not billed again here. Remote CI will not be monitored or manually triggered.

## Verification

Acceptance tests are written first; the initial focused run produced 11 behavioural failures and 5 passes. Actual test/build/browser results and review evidence will be appended before handoff. Automated checks do not replace human screen-reader/native-speaker or Penpot parity acceptance.
