# #331 — Votes tab implementation contract

Target: `release/2.0.0`; started 2026-11-30T12:32:10Z.

## Requirements

- R1: Source/network/freshness precedes the record; never invent provenance.
- R2: Unfiltered closed-while-registered summary uses API totals only, with
  distinct null and genuine zero, four counts and a non-dividing zero bar.
- R3: URL-only vote/actionType/status/page controls; five actions per page,
  reset on filtering, count announcement, anchors retain locale and filters.
- R4: Shared reference/tally cards; absent vote is muted/hollow, open/closed/
  unknown wording, no vote date/rationale; no greyscale or muted links.
- R5: Canonical action target consumes the locator's atomic page directly,
  clears conflicting filters, opens rationale, focuses once per navigation;
  cancellation/obsolete navigation cannot steal focus. Paging/filtering drops
  action and fragment; Back restores target entry. No second page fetch.
- R6: Server-render public summary, rows and verified rationale excerpts;
  anonymous bounded no-store reads, bare-tab canonical, real page anchors.
- R7: Reuse tokens/UI SDK. Summary/sidebar at 1024, stacked filters below 768;
  shared Select grows around wrapped values with 8px vertical padding and
  mobile labels above. Check directory and delegators for regressions.
- R8: All new keys drafted in six catalogs using #459 glossaries; native
  Weblate review remains separate.

## Locked composition

`VotesState` is parsed from search parameters during render. It holds validated
filters, positive page and an optional target; no mirrored React URL state.
`VotesOpening` identifies its exact request key and contains a list page or a
locator union plus verified rationale metadata keyed by URL and hash. Never
seed one request from another. #452's existing DRepVoteLocation wire contract
is unchanged; use its page without an ordinary list refetch.

The public loader forwards no identity. Rationale is fetched only through the
API's verified vote-anchor endpoint, not directly from author URLs. The shared
card accepts initial rationale metadata and external initial expansion. The
list hook exposes fetching, error, retry and successful placeholder data scoped
to the same DRep. #332 can replace scoped recovery inside this composition;
#334 owner controls are not part of this ticket.

## Sources and decisions

Issue #331 body and all comments (none non-system), linked ticket contracts,
AGENTS, CLAUDE, CONTRIBUTING, frontend README, specs 03/06/07 and release stack
rules, #452 locator and #459 glossary rules. Written 29/30 November amendments
win over historical Penpot boards. Fresh checkout has no `.spec` or `.claude`
constitution/template despite CLAUDE references. No external implementation
plan supplied. Default branch/name/scope follow the ticket and question window.
No shared design source or remote infrastructure is changed.

GitNexus sees the old query hook and one Votes-page caller (LOW). Newer card,
label, rationale and Select symbols are absent (UNKNOWN); direct caller and
local-diff inspection supplement, not a claimed clean graph check. Shared card
changes affect Timeline/Impact; Select sizing affects directory/delegators.

## Verification and handoff

The production fixture runner is `pnpm --dir frontend test:votes-browser`.
It uses the real Votes, shared Select/Pagination and reference/tally components;
no deployed backend, real chain or wallet transaction is involved. It verifies
script-stripped public HTML, bare-tab canonical, anonymous bounded reads and
17 browser journeys: six locales in both actual persisted themes at 375px,
shared directory/delegator controls, target/filter/pager/Back lifecycle including
fresh lookup, visible focus, and long-content reflow at 320/768/1024/1280px.
Contrast scans cover muted rows in light and dark. Unit cases cover cancellation,
error versus absence, retained successful data, and null versus zero totals.

The inline adversarial review uses OCR 1.13.13 for file coverage and project
rules, including its excluded tests. Fixed findings include duplicate pager
history, target normalization/refocus, loss of successful filter data, duplicate
verified-anchor reads, unnecessary props and nested conditional expressions.
Native-speaker, screen-reader, Safari/Firefox and live-chain acceptance remain
with #336/#337; full recovery matrix and owner controls remain #332/#334.
The project has no native Status widget on #331, so no status label is changed.
Remote CI is not checked, manually triggered or watched. Routine manual
`app-preview` and `production` deployment jobs remain untouched; no new
configuration, database migration, wallet step or go-live procedure is added.
