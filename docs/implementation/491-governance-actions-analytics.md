# Governance actions Analytics (#491)

## Contract

`/analytics/governance-actions` shares the Treasury/DReps frame and URL state.
The client makes one cached read of `analytics/governance-actions` per network
and period. It checks the response network, served period, source state,
nonnegative counts, additive outcomes, and exactly one entry for each existing
action type. Deposits remain decimal lovelace until exact display conversion.

The seven types reuse `actionTypes` and `actionTypeKeys`, including the existing
`governanceReference` labels. They are separate rows, not seven colour series.
`ChartModel.layout = 'rows'` is the only exception to the five-series limit.
The maximum is calculated from displayed buckets, including six-epoch phone
buckets. Reading still selects an individual epoch and omits zero-count types.

The timing cohort is actions enacted in the period. Its chart may extend left
to include a ratification before the selected period. `referenceValue` uses the
served median, not a mean. `dataThroughEpoch` preserves the receipt boundary
when the last mark is older than the last successful source update.

`ChartDataTable` selects semantic tables or labelled row blocks from its own
container width. Long epoch/action tables preview six rows and expose the rest
on request; the seven outcome rows are always available. `beforeChart`,
`children` and `tableContent` support figures above, rows below and non-epoch
rows inside a card.

## Reproduction

Use Node 26.13.1 and the pinned pnpm version. Install the frontend lockfile.

```sh
cd frontend
pnpm format
pnpm lint
pnpm typecheck
pnpm exec vitest run --maxWorkers=3
NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_NETWORK_MODE=mainnet \
  NEXT_PUBLIC_BASE_URL_API=/api pnpm build
DEV_BROWSER_PRODUCTION=1 DEV_BROWSER_WIDTH=1800 \
  DEV_BROWSER_PATH=/en/analytics/governance-actions \
  DEV_BROWSER_SPEC=cypress/dev/governanceActionsAnalytics.cy.ts \
  NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_NETWORK_MODE=mainnet \
  NEXT_PUBLIC_BASE_URL_API=/api node scripts/test-feedback-browser.mjs
```

The browser fixture intercept must include `/api/`; a broad analytics-path
intercept would also replace the HTML page. The fixture has 73 epochs, zero
rows, all outcomes and simultaneous ratifications. Every value is synthetic.
The browser spec checks 375, 768, 1280 and 1536 CSS pixels in both themes.

## Design and boundaries

The approved spec is `docs/specs/ui-ux/11-analytics.md`, sections 7.1 and 7.4.
Penpot page `27 Analytics`, board `e3f1621d-50df-592c-9e19-86f86676c3f8`, is the
1280 light reference. The native r3177 render archive linked from #489 is
[available in Files](https://qm.2lovelaces.io/files?file=94d7319939164cf5b8992f7b1ac2e8dc).

English messages use the established analytics feature-catalog fallback,
`frontend/messages/analytics-actions.en.json`, rather than creating untranslated
keys in all six complete catalogs. The translation/community review belongs to
#483. Live db-sync reconciliation, Preview/mainnet acceptance, zoom and manual
screen-reader review remain #484. No backend, deployment or CI setting changes
are part of #491. The manual pipeline jobs remain `app-preview`, `production`
and `weblate_screenshots`, subject to their existing conditions.
