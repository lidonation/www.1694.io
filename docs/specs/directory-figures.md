# Directory governance figures (#292)

Target: `release/2.0.0`. Sources: issue #292 and its linked tickets (#290, #291,
#263, #296, #299, #326); `docs/specs/ui-ux/05-drep-discovery.md` sections 3, 3.1,
14 and 15; `docs/specs/directory-metrics.md` (the #290 response);
`docs/home-outlook.md`; `docs/localization.md`; stack decisions spec 07; AGENTS.md
and the ui-sdk skill. Penpot file "1694.io — 14 DRep discovery (optimized)"
(`ab3a8046-4d50-817c-8009-0183fecf5dad`), read on 28 November 2026: boards
`Directory — 1280 — light`, `Directory — 768 — light`, `Directory — 375 — light`,
`Directory: all figures — 375 — light`, `Directory: first load — 1280 — light`,
`Directory: could not load — 1280 — light`, and the 1280 and 375 boards in German,
Swahili, Vietnamese, Japanese and Chinese for the copy.

## Requirements

- R1: Five figures replace the six metric cards: active / registered DReps,
  voting power, voting power concentration, addresses delegating to DReps and
  DRep turnout.
- R2: The first two are the home page's `ActiveDRepsFigure` and
  `VotingPowerFigure`; they are not built a second time.
- R3: Concentration shows four rows (top 10, 25, 50, 100) with a one-line
  explanation. Turnout shows one percentage and a caption saying what it measures.
- R4: The fourth figure is labelled "Addresses delegating to DReps" in all six
  languages. "Registered stake addresses" appears nowhere.
- R5: Three columns from 1024 px (active, addresses, turnout | voting power |
  concentration), two from 768 px (active, voting power | concentration,
  addresses, turnout). Below 768 px only the first figure and the voting power
  total show, followed by a "Show all figures" button with `aria-expanded` that
  opens the rest in place and becomes "Show fewer figures". The opened state is
  component state, never the URL.
- R6: Under the figures sits the source and "Epoch N · updated M minutes ago",
  from the response's freshness values. No stale variant here (#296).
- R7: Bars are decoration: hidden from assistive technology, with every value
  beside them as text. Voting power segments are told apart by the legend rows.
- R8: Loading shows placeholders in the shape of the figures and keeps the
  labels. A failed request shows a dash for each value and keeps the labels, with
  no alert or retry (the could-not-load page state is #296). A `null` turnout
  shows a dash and keeps its caption.
- R9: Amounts use the existing two-decimal short form with a unit (₳ 5.21B).

## Contract

`DirectoryFigures` (`frontend/src/components/directory/DirectoryFigures.tsx`)
reads `useGetMetricsQuery`, the same cached query as the home page. Shared pieces
live in `frontend/src/components/metrics/GovernanceFigures.tsx`:

- `MetricsSource` renders the source, network label and update line for both
  pages; the home page passes `stale`, the directory does not.
- `VotingPowerFigure` takes `breakdownFold`, which folds its bar and legend on a
  phone and leaves the total showing.
- `phoneFoldClass` hides a closed fold below 768 px only, so it leaves the layout
  and the accessibility tree together.

Concentration and turnout are percentages from 0 to 100. A value outside that
range, or not a number, shows a dash and a bar of zero width rather than a
clamped figure. The turnout caption states the six-epoch window from a constant,
so it still reads correctly when the request fails.

## Decisions

- On failure the two shared figures keep their bar and legend rows with dashes,
  as they do on the home page. The could-not-load board draws only the label and
  one dash for them. Concentration follows the board: one dash and no rows.
- The source reads "Source: Cardano" with the network label beside it, as on the
  home page, where the board draws one badge, "Source: Cardano mainnet".
- Percentages show no decimals, as drawn.

## Verification

From `frontend/`: `pnpm format`, `pnpm lint`, `pnpm typecheck`,
`pnpm test --maxWorkers=6`, `pnpm build`.
`frontend/src/tests/components/DirectoryFigures.test.tsx` covers the values, the
label, the fold, failure, null and malformed values, hidden bars, the shared
components, the source line, loading, axe and agent access.
`frontend/cypress/e2e/GetDReps/directoryFigures.cy.ts` covers 375, 768 and 1280 px
in both themes, German and Japanese wrapping on a phone, and a failed request,
with the metrics request intercepted.

## Rollout checks

- Community review of the new strings in all five translations (#299). Swahili
  "{count} bora", and "Show fewer figures", the loading line and the addresses
  label in every translation, are drafts with no board behind them.
- Human comparison with the Penpot boards in both themes.
- On Preview, inspect `drepTurnout` coverage and its denominator before trusting
  the percentage (`docs/specs/directory-metrics.md`).
