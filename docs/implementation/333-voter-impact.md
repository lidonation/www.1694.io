# Voter Impact #333

Started 2026-12-01T11:02:16Z; target `release/2.0.0`.

## Locked contract and plan

The approved 30 November handoff and spec 07 section 21 supersede older boards.
Consume `VoterGovActions` unchanged: `data` contains cast or counted rows;
`totalItems` counts rows and `summary.actions` distinct actions. `periods` retains
all delegations under a filter. Aggregate cards consume only `aggregates` and
never infer totals from paginated votes. `null` is unavailable, never zero.

URL: `page` (positive integer, default 1), `drep` (DRep only); changing the filter
removes `page` and preserves unrelated query parameters. Recovery keeps a valid
DRep filter. Ownership uses the authenticated stake address, not DRep ownership.

Slices: URL/query recovery and composition; aggregate cards; vote attribution;
localized strings and browser verification. Existing shared controls supply
selection, pagination, links, focus and popover behavior.

## Requirements

- R1: heading/own-page wording; existing Overview/Impact route tabs retained.
- R2: URL DRep filter, pagination, count distinguishes rows/actions, all DReps retained.
- R3: full reference/tally cards, cast DRep/period and stable rationale destination;
  counted cards have no caster, date or rationale action.
- R4: seven type rows, four labeled numbers/bar; API totals independent of list.
- R5: exact treasury parts, amounts/counts/shares/ring and definition bubble.
- R6: automatic band/count/summary, DRep-only filter and no totals.
- R7: loading, initial error/retry, empty, never/unknown, unknown DRep, past-end.
- R8: retained stale/refresh-failed content, missing reference and period notices,
  truthful source/provenance and independent null aggregate states.
- R9: responsive alignment/order, keyboard/focus, dark/light and six locales.

## Guidance and decisions

Read ticket and all notes, linked prerequisite descriptions, approved HTML design
handoff/prototype, AGENTS/CLAUDE, README/CONTRIBUTING, frontend README, docs UI,
localization, activity spec and #322 implementation notes. The referenced
`.claude/docs/project-constitution.md` and `.claude/docs/specs` do not exist; tracked
`docs/specs` applies. No other applicable nested agent instructions found.
Question window default: ticket scope/target/naming; live-chain, native translation
and assistive-technology gates remain owned by #336/#337/#465/#466.
GitNexus hook impact LOW: one Impact-page caller. Current ImpactVoteCard and
votesFreshness are absent from its older index; local caller search supplements
this unknown result. Page route has no resolved callers, not proof it is unused.

## Implementation and verification

R1–R9 are implemented in `ImpactTab`, `ImpactAggregates`, `ImpactVoteCard`, the
filter-aware query hook and `voterImpact` URL/identity helpers. The existing
Overview/Impact navigation already covered all six catalogs and is unchanged.
The baseline unfiltered response supplies the whole By DRep record while a
separate filter-keyed response supplies the list and both aggregate cards.
Requests are abortable. No previous filter/address result is labelled as current.
DRep key and script credentials remain distinct while CIP-105/129 aliases merge.

New retained frontend acceptance: 33 tests across composition, actual query
wiring and URL/identity boundaries. Existing shared-reference expectations now
include the required period. Counted Yes/No translations are added and counted
labels are hollow, without changing cast labels. All six catalogs contain drafts;
glossary, ICU parity and translation-debt guards pass. The human Weblate Swahili
`shell.pulse` update from refreshed target `1f30dc33` is kept; only its now-stale
English-debt entry is removed, as the monotonic guard requires.

Final local checks: frontend 2,330 tests, backend 1,047 and queue 223, all passing,
with at most six unit-test workers. Backend and queue SQL tests use disposable
`pg_virtualenv` clusters. All package lint/build checks pass (existing warnings
outside changed code remain). Frontend formatting and application/Cypress type
checks pass. Production build passes. No tests were disabled, skipped or relaxed.

The full HTTP suite with ACTIVITY/TIMELINE/NOTES isolated database settings has
81 passing tests. Its existing full AppModule health bootstrap times out looking
for the Compose `web_db` service, and `drep-claim.e2e-spec.ts` has no test suite.
These are recorded release gates, not a full-HTTP-green claim.

24 production Chromium browser journeys pass, including 12 ready-state renders
(320/375/768/1024/1280/1536 px, light/dark), alignment, card-width reflow,
filter/reload/back, keyboard bubble/return focus, loading, null totals, automatic
rows, failures and distinct empty/period/reference states. Axe runs on each of
the 12 ready renders. Native Enter uses CDP keyDown carriage-return text, matching
`scripts/profile-keyboard.mjs`; Cypress synthetic button activation did not
exercise that default reliably. The method is retained in the browser spec.
Rendered samples inspected: ready 1280 light and 375 dark. This is sampled visual
review, not complete Penpot parity or WCAG conformance.

Inline lido-pr review used OCR v1.13.13 rules and direct full-diff review, including
JSON/test/doc files. Fixed credential-kind alias collision, direct nested
conditionals, recovery focus, counted provenance suppression and native browser
input wiring. Final review has no remaining code findings. GitNexus cannot inspect
this isolated checkout (`not a worktree of repo`); this is an unavailable graph
check, not a clean graph result. Local caller/diff review supplements it.

## Delivery and release boundaries

No backend runtime contract, migration, secret or remote infrastructure changed.
A pre-existing prerequisite service test now checks aggregate passthrough against
its injected aggregate result rather than the retired pre-#456 null default.
No merge, deployment, remote CI trigger/retry or manual job is authorized here.
Remote CI is not checked. Manual release deployment remains `app-preview` and
`production`, gated by human release approval. No new per-feature ops step is
introduced; shared release deployment is not billed again.

Live source retention/boundaries and hand reconciliation remain #455/#456/#466;
VoiceOver/NVDA, Safari/Firefox and zoom remain #337/#465; native language approval
remains #336. The issue has no native STATUS widget. Its labels and all other
metadata remain unchanged; no label-based status workaround is used. Non-closing
`Refs #333` is retained; the native mentioned relationship is verified on delivery,
not inferred from the branch name. Project auto-close is enabled, so closing
keywords and explicit closing relationships are not used.
