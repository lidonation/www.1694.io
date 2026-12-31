# Entity directory API (#497)

Target `release/2.0.0`. Sources: #497 (all notes/relations), #496, #499, #503,
#364, spec17 sections 3–6/10/15/18–19, registry/figure contracts, governance-action
list and validation patterns. Read root AGENTS/CLAUDE/GEMINI/README/CONTRIBUTING,
backend README, validation spec, dependency notes, roadmap and CI. A fresh bounded
hidden/ignored/parent discovery found no `.spec` or `.claude/docs` constitution or
additional guides; checked-in specs and the explicit ticket supply the contract.

## Requirements and contract

- R1: Public `GET /entities`; trimmed case-insensitive names-only literal substring
  `q`, seven stored kind values, `profile=claimed|unclaimed`, safe positive page.
  AND filters, 24 rows unless `limit` says otherwise. Invalid known values yield field-addressed Zod400s;
  unknown keys strip, including pageSize, per backend validation convention.
- R2: Case-folded C-collation name order then immutable id. Both totalEntities
  (named, listable entities before filtering) and totalItems (after), currentPage,
  itemsPerPage, totalPages.
  Empty/past-end requests retain counts and return an empty data array.
- R3: Slug/name/kind, exactly the three registry status values, permission-gated
  logo paths and independent governance/off-chain tie counts. No private manager,
  email, challenge or proof fields. Old live Last confirmed links still count
  through #496's active-link projection; this reader never demotes links by age.
- R4: Awarded embeds the exact EntityFigure from #499: amount with source/date,
  chain zero, Not published (no amount), or Not attributable (reason key). An
  organisation also serving as a group instead returns the shared
  `{kind: 'on group page', groups: string[]}` reference. No second money type.
  `paidInUsdm` stands beside it when USDM agreements paid the entity (#884).
  `awardedTotals` adds every program, Project Catalyst included: one exact decimal
  per currency, never converted, and `missing` names what it leaves out
  (`unpublished`, `shared`, `catalyst`). It is absent for a group. The awarded order
  uses it: all ada, then USD and USDM together, then a true zero.
  Treasury reads are held in memory and refreshed behind the answer (5 minutes). Catalyst
  amounts come from the [saved copy](../specs/914-saved-catalyst-awards.md), and
  `catalystReadAt` is the oldest date it was read for the rows of the page.
- R4a: Each row also has the columns of the directory table (#912, [spec](../specs/911-entity-directory-views.md)).

  | Field | Meaning |
  | --- | --- |
  | `paidTotals` | Paid out so far, in the shape of `awardedTotals`: treasury payments, USDM agreements and what Catalyst projects received. A `0` is there only when every figure behind it is published |
  | `fundingSources` | The sources with at least one award, in the order of `AWARD_SOURCES` |
  | `unavailableSources` | Sources that could not be read, so the other award figures leave them out. Absent when all were read |
  | `awardsCount` | How many awards the entity's own list has (`GET /entities/:slug/awards`) |
  | `lastAwardDate` | The newest published award date, or null. Never a guess |
  | `actionsReceivedCount`, `actionsAdministeredCount` | The two parts of `governanceActionsCount` |

  A funding group has only the two action counts; the rest is on its group page.
- R4b: `sort` is `awarded` (default), `paid`, `last-award`, `name`, `proposals`,
  `off-chain-proposals`, `received` or `administered`. `dir` is `asc` or `desc`; without it a name
  starts at A and everything else with the most. Rows without a value come last both ways. `currency` (default `ADA`) picks the one
  currency that `awarded` and `paid` compare, spelled as in the totals (`USDM`, not `usdm`). `proposals` still adds governance actions and
  off-chain proposals, as before; `off-chain-proposals` counts only `offChainProposalsCount`, the
  table's Proposals column (#913). `limit` is 1 to 100, 24 by default. An invalid `dir`, `currency`
  or `limit` answers 400. The number of reads does not grow with the rows.
- R5: Oldest public-record observation date across the directory, never import or
  request time, unaffected by filters or entity-authored edits. Reuse actionFreshness
  and its >2 observed epochs rule. The historical record has no epoch; stale is
  null, not false. A proposals sync cannot freshen this independent source.
- R6: Retained schema, PostgreSQL and HTTP acceptance with5/512 entities; actual
  AppModule route, full local regression checks, full-diff inline review.

## Decisions and dependency

Backend only: no UI, claims, wallet proofs, public mutations or remote deployment.
Five-minute questions received no answer; stated defaults apply. Search escapes
SQL wildcard characters. Counts include network-qualified registry ties; no new
network filter or ownership inference. Logos require a valid permission-bearing
value and one of the four permissioned #496 identities.

One SQL snapshot supplies identity/card counts, paging, global provenance and both
totals; the chain epoch is read concurrently with it. One call to
EntityFundsService.read supplies the requested page's figures; empty pages make no
funds call. Its existing reader deduplicates action references
and reads figures on its configured network. Per-action financial reads remain
inside that shared reader, not a second directory implementation. Missing/error
funds reads fail rather than falsely becoming Not published.

#499 appeared as Ready MR!863 during this run. Its exact commits af19aa94 and
2f2377fe were merged into this feature branch without rewriting history or changing
them. This supersedes the first Draft's blanket Not published fallback. Prefer
merging !863 first so this MR's review diff shrinks to the consumer work. Neither
MR was merged into release by this run. No #499 work or its previous time is billed
again. The supplied-figures migration belongs to #499 and runs at backend startup.

## Verification

Node26.13.1/pnpm12.21.0, disposable PostgreSQL17 and Redis only:

- Backend:1675/1675 unit/SQL tests, no skips; full lint/typecheck/Nest and production
  builds pass. Changed-source Prettier passes, new consumer files have no warnings.
- HTTP:124/124 across11 files, all60 canonical migrations, one worker. AppModule
  reads the real four-row registry and shared group-page figure contract. Only the
  chain tip is fixture-backed; no live chain or real-wallet acceptance is claimed.
- Unchanged frontend: format/lint/typecheck,3976/3976 tests and production build.
- Unchanged queue: lint/typecheck/build,421 passing, two existing optional
  ClickHouse tests skipped because none is configured. Real PostgreSQL quota and
  Redis/BullMQ resumptions pass. Dependency files do not affect either package.
- Unit packages run sequentially at six workers, at most six total. HTTP serializes
  existing performance fixtures. Default local PostgreSQL JIT hit the unchanged
  activity test's180s timeout; full suite passes with PGOPTIONS=-c jit=off (final101s).
  No source, timeout, assertion or index contract changed. Unit config leaves
  PDF_BASE_URL unset; whole-app config uses an HTTPS dummy URL. Initial setup/config
  failures were corrected and complete suites rerun, not skipped or weakened.
- New tests first failed without schema/reader, and the five funds integration
  cases failed against the blanket fallback. Retained tests prove all four Awarded
  variants pass unchanged, exact large lovelace strings retain precision, one batch
  call per page, group references, and a missing funds result yields503.
- OCR1.13.13 selects the full diff, including dependency commits; every selected
  and default-excluded test/doc was reviewed. No remaining implementation finding.
  Dependency tests were rerun with database variables enabled (not their original
  partially skipped verification). No extra billable nested review.
- GitNexus1.6.12 indexed this checkout; FTS unavailable but call graph usable.
  Production integration impact is low (one direct list caller, no affected flows).
  An early critical aggregate came from the new test query spy reaching shared
  TypeORM query edges; actual diff edits no shared database method. This was
  inspected, not suppressed.
- Remote CI is not checked. No job manually triggered, retried or watched.

## Rollout

No new consumer migration/secret/flag/job. Shared release jobs remain human-run:
app-preview and endpoint smoke check after review/merge, production after normal
promotion to main. weblate_screenshots is optional/manual/allow-failure, irrelevant
here. Apply #499's migration before the integrated backend reads entity_figures.
Freshness remains explicitly unknown until the public source records an epoch.
