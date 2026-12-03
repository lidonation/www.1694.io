# Cycle figures (#380)

## Sources and scope

- Work item [#380](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/380), all notes and linked prerequisite issues #371/#375/#376, shared-chart tickets #328/#333/#345 and related #480/#533.
- Spec 09 sections 6.2a, 7, 15.2/15.3 and 18; release-stack decisions; repository AGENTS/CLAUDE/CONTRIBUTING; existing chart, tally, source-figure and summary-card implementations.
- Started on the unmerged #379 branch with permission. Rebased onto `release/2.0.0` after !800 merged. The new merge request targets the release branch, not main.
- The applicable specification is in `docs/specs/ui-ux`; the older CLAUDE `.claude/docs` paths are absent. No additional hidden project instructions were found in this isolated clone or its bounded parent directory.
- UI SDK beta.10 installed documentation was read before UI changes. No dependency, token, schema migration, environment variable or wallet flow was added.
- Live Penpot read timed out. This is specification- and token-based implementation, not a claim of pixel parity or native-device acceptance. No shared design source was modified.

## Requirements

| ID  | Contract                                                                                | Durable checks                                                                    |
| --- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| R1  | Render only available, nonempty chart series; retain a measured zero                    | `CycleFigures.test.tsx`, `cycleFigures.test.ts`                                   |
| R2  | Question headings, exact values, units, read dates and same-value tables in raw HTML    | `CycleFigures.test.tsx` raw/render/table checks                                   |
| R3  | Ordered labels and non-colour fills/outlines; both themes                               | Shared `BudgetBar`, summary regressions, Cypress greyscale/axe matrix             |
| R4  | Monthly figures above columns, same rows below 480px card width                         | `cycleFigures.cy.ts`                                                              |
| R5  | DAO round 1, round 2 and combined source cards, chain first, no own-report bars         | `CycleFigures.test.tsx`, catalogue and round-read tests                           |
| R6  | Two columns from 1024px; mobile closed below 768px; keyboard button, no URL change      | `cycleFigures.cy.ts`, raw-HTML test                                               |
| R7  | Group/cycle-only cache, seeded anonymous HTML, source failures not stale numbers, retry | `CycleSummaryPage.test.tsx`, `CycleFiguresRegion.test.tsx`, transport scope tests |
| R8  | English messages from the start, UI SDK controls and accessibility                      | Vitest axe and agent operation, Cypress axe/keyboard                              |

## Consumer contract

`cycleFiguresSchema` validates the chart-only projection of #371 and reuses the card schema's figure, comparison and returns primitives. The card and chart projections keep separate cache entries, but both read the response through the shared `cycleSummaryResponseQuery`, so an unseeded list makes a single summary request per group/cycle; edits to search, filters, order or pagination make no further request. The chart seed is only accepted under the exact returned group/cycle. A failed refresh hides cached chart values immediately.

The server page loads `getCycleFiguresSeed` anonymously through `getPublicJson`: bounded requests, no forwarded cookies/authorization, no redirect, no shared cache, schema allowlist. The chart disclosure keeps its contents mounted. Every exact-value table, unit and source stamp is consequently in the raw HTML even when the phone disclosure is closed. Source read dates accept the actual API's ISO date-only format and ISO timestamps. The summary-card date boundary is corrected by the same regression.

For Cardano Builder DAO (`BUILDER_DAO_GROUP`/`BUILDER_DAO_ROUNDS` in `lib/fundingGroups.ts`), round 1 and round 2 summaries are read independently. The selected round read is deduplicated within the chart request. A failed sibling is `null`, never zero or a partial total, and offers retry. Only two measured distribution values with matching read dates are summed for the explicitly labelled both-rounds card. The different-dates notice appears only when both rounds are measured; an unavailable round shows the unavailable notice. Group quotations come from the public group catalogue, stay quotations, and are not converted into bars. Each card delegates comparison, source/date labelling and disagreement text to `FigureBySource`; layout uses `FigureSourceGrid` (three columns only from 1024px).

`BudgetBar` extracts the existing summary bar, preserving its pattern/legend pairing. Cycle comparison rows use a common maximum rather than adding awarded and distributed together. The epoch-specific Analytics SVG card is not repurposed for calendar months or process steps. The new `ChartTableSwitch` is the reusable UI SDK-backed chart/table control. No MUI, hand-rolled role widget, CSS module or second styling system is introduced.

## Decisions and evidence limits

- On-chain versus not remains summary card 1, as explicitly designated in the specification; it is not duplicated as a second chart.
- Other returned series are data-driven, not a fixed number of cards. The current DAO API can return steps, round distribution, monthly distribution and scoped returns; these are all retained rather than discarding available chain figures to force the ticket's illustrative two-chart count.
- The Intersect series currently contains four step rows, not the specified fifth enacted row. The UI does not hard-code 37 or derive a missing step from a different card. Completing that source series remains upstream #371 evidence work.
- API labels (rounds, scope names, milestone names and step labels) remain source text. Only interface prose is in the English catalogue; #389 owns translations.
- All dates and scan-coverage sentences are retained. A true zero is not generalized beyond its scan scope. Actual spending remains explicitly unpublished beside the reported planned split.
- GitNexus resolves obsolete/unindexed symbols and rejects this isolated clone for change analysis. Its results are inconclusive, not a safety pass. Direct imports, OCR rules, full-diff review and local checks cover this change instead.
- Voting-body charts are #381/#384. Live source comparison, native readers, real wallets and deployed acceptance remain #390; no chain write or deployment is part of this work.

## Repeatable verification

Use pinned Node 26.13.1 and pnpm 12.21.0. Run `pnpm install --frozen-lockfile` in each package. Frontend: `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test --maxWorkers=2`, `pnpm build`.

Browser matrix: `DEV_BROWSER_PATH=/en/dev/cycle-figures DEV_BROWSER_SPEC=cypress/dev/cycleFigures.cy.ts NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=preview NEXT_PUBLIC_BASE_URL_API=/api node scripts/test-feedback-browser.mjs`. It uses public fixed data, four widths (375/768/1024/1280), both themes, greyscale, same-value tables, narrow-card rows and axe without disabled rules. Native Chromium separately verifies Enter/Space open-close-open on both phone themes and chart/table axe in the same eight combinations. Wait for the SDK trigger's `aria-controls` relationship before keyboard input so SSR markup is not mistaken for hydration.

Backend and queue regression checks use disposable PostgreSQL databases, one database per test URL variable, and a disposable Redis port. Set the generic `DATABASE_*`/`REDIS_*` variables for whole-app E2E too; backend session boot additionally needs an ephemeral test-only `GOVTOOL_SESSION_ENCRYPTION_KEY` and a syntactically valid HTTPS `PDF_BASE_URL` pointing to an inert test host. No saved session or production secret is needed. Run full unit suites with two workers, E2E with one, then each package's types, lint, formatting check and build. Never point these suites at shared databases.

No remote CI is manually triggered, retried or watched. Manual `app-preview`, `production` and optional `weblate_screenshots` remain untouched and belong to the normal release process. The final MR and checked HTML receipt carry the observed check results and retained screenshot evidence.

## Review and observed evidence

The full-diff inline review uses OCR 1.13.13 delegation rules (including its excluded documentation/JSON), not an external reviewer. Fixed during review: a verbose table-switch label overflowed a phone card; the visible action is now short while its accessible name retains the chart title. The changing-action table button announces the active view through an accessible description and polite status text, not a contradictory changing-label pressed state. The DAO aggregate requires matching read dates, cannot be partial, and numeric reported amounts outside safe exact conversion remain quotations. Regression tests cover the source-date mismatch. Existing list tests now count only proposal articles/metadata reads, not independent summary regions.

The retained browser sample uses all sixteen Intersect months from the public 19 November evidence snapshot. Cypress ran on Chromium with eight passing scenarios; native Chromium independently ran eight chart/table/axe combinations, with no page errors or horizontal overflow. Enter/Space open-close-open passed on both phone themes. The nine sampled bar outlines have minimum contrast 10.11:1 in light and 7.98:1 in dark against their cards; monthly outlines use the primary text token. Greyscale captures were inspected for readable labels and distinct solid/striped/outlined marks. This is not a native screen-reader or pixel-parity claim.

The first Electron/Cypress attempts encountered Next dev-tools errors; no exception rule or accessibility check was disabled. Native browser inspection isolated correct keyboard behavior, and the final Chromium Cypress matrix passed. Earlier server E2E attempts lacked local application settings; the corrected runs use disposable services and ephemeral test encryption. These setup retries did not change product code or weaken tests.
