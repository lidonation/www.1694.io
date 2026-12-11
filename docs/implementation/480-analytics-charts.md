# Shared Analytics charts (#480)

## Scope and sources

Reusable frontend-only charts and a fixed-data development route. No Analytics route, API, backend, chain read, network request, new chart dependency or deployment is introduced. This is the component delivery, not approval of the five Analytics tabs.

Sources: work item #480 and its 2 December 2026 comment; current `docs/specs/ui-ux/11-analytics.md` sections 3.3 and 4 (including the six-epoch scale correction from #489); `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, frontend README, release stack decisions and the installed ui-sdk beta.10 docs. The referenced `.claude` constitution/spec directory is absent from a fresh release checkout; the tracked spec governs. No extra adjacent or hidden project guidance was present. Penpot page 27 is the named design reference; direct pixel parity and native-screen-reader acceptance are not claimed here. They remain with #484. Language review remains #483.

## Consumer contract

Import `ChartCard` from `@/components/charts/ChartCard` and the types from `@/components/charts/chart.types` (there is no barrel file). `ChartModel` has one unit, one to five ordered series, a closed inclusive epoch period and rows. Row ids are unique, `ended` is an ISO date/time, values are finite numbers or exact decimal strings; null means unavailable, never zero. A missing series key is invalid. Non-mark charts have one row per epoch. Marks may have several items per epoch; supply a human label or the row id is used. Values for `ada` are **ada**, not lovelace: reuse `lovelaceAdaValue` at the adapter boundary. Preserve decimal strings through that conversion.

The `sentence` callback receives the same sorted, period/coverage-filtered rows as the chart and table, the ordered series and the full-value formatter. Build the chart-specific narrative from one whole ICU message with placeholders; summarize every relevant series and never pass a canned sentence unrelated to the data. Reading/table values bypass compact preferences and retain six fractional ada digits. SVG geometry alone converts to Number; it must not be used for ledger arithmetic.

`view` is controlled (`chart` or `table`). The later frame ticket #479 owns its URL state and tab-wide switch. `status` is `ready`, `loading` or `error`, `onRetry` is required. `stale`, `onRecordFrom`, `updatedEpoch`, source, unit description and optional curated provenance come from the caller, not from assumptions about the clock. Series flagged derived have outline bars/marks, and the card uses the existing hollow Derived badge.

Bars and bands are stacked from zero. A single line may omit zero; `startAtZero` explicitly anchors it. All lines are unfilled. Marks draw an arithmetic average across the plotted item values. There is one unit and scale per plot, never a dual axis. Compose two `ChartCard` instances for separate quantities; later tab-specific compound cards can reuse `ChartPlot` and `ChartBar` within their wrapper.

On viewport widths below 768px bars sum six successive epoch slots, aligned to the requested first epoch. The last group can be shorter. The scale is calculated from those drawn stacked totals. A stack containing a null part is a gap, not an invented zero. Tables/readings keep individual epochs, even on a phone. Narrow desktop half-cards do not aggregate bars. Epoch labels include both period ends; interior labels are rounded at the appropriate magnitude.

`ChartReading` is a ui-sdk primitive with a single focusable group. Left/Right move between available epochs, Home/End reach the first/last, Escape clears. Pointer/touch select the nearest epoch. The value strip is above the plot in every size, never covering it; it stays after a touch. All items in a marks epoch are read. The live region has exactly the strip's words. The visible narrative and table are the text alternatives; SVG is decorative to assistive technology.

`Table` supplies the semantic table, caption and headers, and its existing mobile labelled blocks. Rows are newest first, six initially, then all in place. A half-card with at least four series omits the date column as specified. Selection is epoch-based, so changing data cannot accidentally select another row by index.

## Reuse and tokens

#380 has not landed a shared chart bar on this base. This change owns the shared SVG `ChartBar`; #380 should reuse it where applicable, plus the existing `valueFormatters` amount helpers that this change already uses. No existing directory or governance figure component is copied.

`data-1` through `data-5` are DTCG `$value` references to the five decided roles. Their mode projections are expanded by the existing generator; tests require those projections to equal their roles and clear 3:1 on `surface-raised` in both modes. Regenerate using `node frontend/scripts/generate-tokens.cjs`. Do not modify the generated CSS by hand. Chart series use only the five data roles; axes, surfaces and focus use the existing semantic tokens.

The only shared UI contract widening is `InfoBubbleProps.children: ReactNode`, enabling its Definitions anchor without changing bubble behavior. Its prior string consumers still work. Local impact analysis reported HIGH (four direct callers/two processes); existing InfoBubble tests and the whole frontend suite were included.

## Development and verification

Run `/en/dev/analytics-charts` in `pnpm dev` for both themes, all four kinds, five marks, loading, failure/retry, empty, stale and late-history fixtures. The route is `page.dev.tsx` and excluded by the production build. Shell ownership stays with the locale layout. A data attribute indicates fixture hydration for tests, not product state.

```sh
pnpm --dir frontend test --maxWorkers=6
pnpm --dir frontend format
pnpm --dir frontend lint
pnpm --dir frontend typecheck
pnpm --dir frontend build
cd frontend
DEV_BROWSER_PATH=/en/dev/analytics-charts DEV_BROWSER_SPEC=cypress/dev/analyticsCharts.cy.ts node scripts/test-feedback-browser.mjs
```

The browser suite covers 375/768/1280/1536px and both themes, grouped scales, no horizontal overflow, keyboard, touch/pointer reading, Definitions, retry and table expansion. Component tests include axe with colour contrast disabled in jsdom, plus actual token contrast computation in node. Geometry tests include a deterministic 100-range regression check, null gaps and decimal precision. This is not a WCAG conformance claim or a native screen-reader test.

No new manual deployment job, secret, migration or feature flag is required. Existing `app-preview`, `production` and `weblate_screenshots` remain human-controlled and were not triggered. None is needed to exercise this development-only page locally. Remote CI is not watched by this task.
