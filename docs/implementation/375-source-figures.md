# #375 — shared budget figures

Started: 2026-12-02T15:48:35Z. Base/target: release/2.0.0.

## Sources and scope

Read #375 and its notes, linked ticket context, AGENTS.md, CLAUDE.md,
README.md, CONTRIBUTING.md, frontend README, release stack spec 07, budget spec 09
sections 6.2a, 10 and 15.2, shared Badge/Link/Icon and #326 value formatters.
The legacy .claude constitution/spec/template paths referenced by CLAUDE.md
are absent in this checkout; docs/specs/ui-ux/09-budget-proposals.md is current.
No additional hidden/parent project guidance was found in the isolated checkout.
Page integrations remain in #378–#385; no endpoint, page or schema is replaced.
New symbols have no existing callers. Shared formatters and UI primitives are
consumed unchanged. No new widget role or interaction behavior is needed.

## Requirements

- R1: one source row per report; chain first/primary; source and read date in names.
- R2: numeric disagreement/equality and own-report conflicts in neutral bold words.
- R3: no group reporting => chain only; missing metric => No figure from the group.
- R4: quotations preserved; group-only figures explicitly attributed in a sentence.
- R5: uniform below/beside arrangement; three-card groups stack below 1024 px.
- R6: shared outlined stub, explanation, wallet link only for not-published.
- R7: exact zero retained; no fabricated numbers; full ADA and preference-aware dates.
- R8: English message catalog, source icons, nonbreaking dates, accessibility checks.

## Locked contract

`figures.types.ts` defines presentation input, not a speculative backend DTO.
ADA is an integer lovelace string (exact bigint comparison); counts are safe
nonnegative integers; percentages are finite numbers from 0 to 100. Source
readAt is an ISO calendar date (`YYYY-MM-DD`), as the funding-groups API
returns it; the cycle summary parser also tolerates an offset ISO timestamp. Adapters in #371/#372 consumers must supply validated
values, source labels and stable IDs. No network request is made by components.
Quoted text is never parsed as a number. Missing states are explicit unions,
not nulls or falsy amounts. A group's overall reporting state is independent of
its reports for this metric. Source labels and quoted text remain as published.
Amounts always use #326's full/signing context here (short form is only for bars).
Dates use its preference-aware formatter with spaces made nonbreaking; accessible
names retain the full absolute read date even when the visible date is relative.

GitNexus detect_changes cannot inspect this isolated checkout (different host path);
manual staged diff/import review is used instead, not claimed as a graph pass.

## Decisions and consumer usage

Import `FigureBySource` / `FigureSourceGrid` from
`@/components/budget/FigureBySource` and `FigureStub` from
`@/components/budget/FigureStub`. Pass a metric label translated by the consuming
page. `groupReports=false` renders the chain alone; `groupReports=true` with no
reports renders the explicit missing-metric sentence. Omit `chain` for knowledge
only the group holds. Reports are ordered by the consumer's source priority; the
first report drives the chain comparison, and all comparable own-report pairs
are checked for disagreement. Quotes and unlike units are never compared.

English source dates use en-GB's day/month/year order to match the explicit
acceptance name; other locales retain their own order. The shared date formatter
still governs date/relative preferences. ADA keeps the shared full formatter's
minimum two decimals (the examples' integer sums are not a new formatter rule).
The English-only supplemental catalog follows the existing note feature pattern;
a future `budgetFigures` namespace overrides it, without seeding fake translations.

Beside layout falls back consistently to below layout when the component's own
container is narrower than 28rem. This avoids orphaning or overflowing an unbroken
read date inside a narrow card, even on a wide viewport. Three-card groups switch
to columns only at the existing `shell` (1024px) breakpoint.

The wallet destination is the ticket's placeholder, pending #374/#364. This MR
neither creates that route nor claims the wallet flow works. #371/#372 adapters,
page integrations, live-chain acceptance, translations (#389), native screen
reader and human design acceptance remain in their corresponding tickets.
Penpot boards were not freshly read back in this run; layout follows the current
written spec and is tested locally, not claimed as pixel-level design sign-off.

## Verification and review

- Acceptance tests were first run red because the new components did not exist.
- 18 focused tests cover R1–R8, including exact names, relative dates, quotes,
  explicit missing states, locale grouping and light/dark axe checks.
- Seeded exact-money coverage exercises 100 pairs in both directions beyond
  JavaScript's safe integer range; invalid counts and amounts are rejected.
- Three deliberate breaks (wallet-link condition, numeric difference, chain row)
  were each caught by the retained tests, then restored.
- Seven Chromium browser cases cover 320, 375, 768, 1023, 1024, 1280 and 1536px
  in both themes: card-contained dates/figures, stack breakpoint, contrast and
  the actual link's 44px target. Dev gallery is excluded from production builds.
- Local database suites ran against a disposable PostgreSQL 17 instance only.
- Inline lido-pr review used OCR 1.13.13 rules; all 11 changed files were reviewed,
  including the two test files OCR excludes by its default path rule. No remaining actionable code findings. No separate review time
  entry is created by the nested review.
- One whole-frontend run hit an unrelated Mesh import's existing five-second
  timeout under contention; rerunning with four workers passed without changing
  or weakening the test.
- Remote CI was not checked, triggered, retried or watched. No merge/deploy.
- Human-controlled pipeline jobs remain `app-preview`, `production`, and optional
  `weblate_screenshots` (allow_failure); none was triggered here. Routine release
  deployment is shared across features and is not billed again for this component.
