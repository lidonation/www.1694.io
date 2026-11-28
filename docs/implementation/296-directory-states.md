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

Existing API contract from #289: top-level updatedAt, epoch, chainEpoch; per-row metadataStatus. No new API fields. The existing isMetricsStale function and its two METRICS_STALE_* constants remain the single freshness rule for home and directory. Missing/invalid provenance is conservatively not current. The query hook adds isDRepsFetching and refetchDReps without removing existing fields. A failed background refresh retains rows but explicitly warns that the latest data could not be checked.

## Sources and decisions

Read #296 and its linked implementation/design issues (#253, #263, #289, #294, #239) and comments; specs 05 sections 7/7.1/15; CONTRIBUTING, README, frontend README, AGENTS and CLAUDE; current feedback primitives, metrics freshness, list SSR and browser harness. The referenced .claude/docs constitution/spec directory is absent; the maintained docs/specs/ui-ux specification governs this work. Current project design tokens and existing components are authoritative, not a new aesthetic.

Translation keys will use English fallbacks across catalogs as in neighboring directory changes; native-speaker/community review belongs to #299. No backend/indexer changes or profile redesign. Clear filters resets search, filters and page, preserves sort and unrelated parameters, matching the toolbar's discovery reset. SSR keeps the existing dynamic no-store HTTP 200 recovery document (not a 404); API failures remain non-success upstream and are rendered as unavailable. No page response caching of failures.

Manual CI deployment jobs preview and production are human-only and untouched. Routine release deployment is shared with other release MRs, not billed again here. Remote CI will not be monitored or manually triggered.

## Verification

Acceptance tests are written first; the initial focused run produced 11 behavioural failures and 5 passes. Final local verification: 1,312 unit tests in 149 files (six workers); formatting, lint (zero errors with existing warnings), application and Cypress type checks; production build; streamed-first-paint and script-stripped public HTTP checks; and all 72 affected production-browser tests across seven specs passed, with retries disabled. Frontend CI contracts: 9/9 passed. Five state variants have semantic axe coverage; empty/error/stale/names states also have browser axe/contrast/reflow checks at 375, 768 and 1280 pixels in both themes. Automated checks do not replace human screen-reader/native-speaker or Penpot parity acceptance.


## Final review and handoff limits

Inline adversarial review covered the complete 30-file target-to-feature diff, including seven test files excluded by OCR. OCR v1.13.13 supplied project rules. Five findings were corrected: whole-frame loading replacement, keyed-boundary pagination focus loss, malformed browser success handling, preservation of existing translations, and nested/untyped new state code. Final review has zero open code findings. The result boundary remains unkeyed so pending pagination focus tracking survives server updates; the table replaces rows immediately while waiting. The page wait is keyed to the URL it was requested from: the requested URL landing, or any newer toolbar/sort write superseding it, ends the wait, so the list never stays on placeholders (follow-up review).

The extra browser-runner contract check is 19/20 because three pre-existing specs have no timing entries: GetDReps/directoryFigures.cy.ts, Locales/walletMessages.cy.ts and NewNote/unsavedChanges.cy.ts. The same failure was reproduced in a clean target d62676f20 checkout. No timing inventory files or test gates were changed. Full affected directory browser acceptance is 72/72.

Penpot get-file retrieval timed out; pixel parity is unverified. The optional impeccable-design skill was unavailable. Four representative production captures (375px light empty, 375px dark error, 1280px light stale, 1280px dark names unavailable) were inspected for hierarchy, readable copy, clipping and visible recovery actions; no additional implementation defect was found. Screenshots are embedded in the attached HTML handoff, not committed as scratch images. Human screen-reader/native-speaker and real-source acceptance remain open.

GitNexus impact checks reported low/unknown risk, with manual text confirmation of the list/hook callers. Its remote change detector points at the canonical checkout, not this worktree, so its empty output was not treated as evidence of scope; the actual Git diff was reviewed directly. No native Status widget is present for #296, so status/labels are deliberately unchanged. The configured native status cannot be simulated with labels under this workflow.

Verification methods: pnpm test --maxWorkers=6; pnpm format; pnpm lint; pnpm typecheck; pnpm test:directory-browser; python3 ci/tests/frontend-checks.test.py; node --test ci/tests/browser-runner.test.mjs. Fixture-only state cases live in cypress/fixturesBrowser and the portable intercepted empty/error case stays in cypress/e2e/GetDReps/getDReps.cy.ts. The production harness uses ephemeral loopback ports and removes its own servers. No remote CI watch, trigger, merge or deployment was performed.
