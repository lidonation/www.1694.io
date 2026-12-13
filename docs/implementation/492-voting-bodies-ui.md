# Voting bodies Analytics UI (#492)

## Sources and scope

The four cards at `/analytics/voting-bodies` implement work item #492 and spec 11 sections 7.2, 7.4 and 9. The source board is Penpot page 27, `Voting bodies` (approved in #489), with archived native renders at revision 3177, Files `94d7319939164cf5b8992f7b1ac2e8dc`. The live design API timed out; the archive and tracked specification were used instead. Root guidance, frontend README, release stack decisions and the installed ui-sdk beta.10 instructions apply. The obsolete `.claude` constitution/spec paths do not exist on this checkout.

## Contracts

The client validates `/analytics/voting-bodies` with Zod, using the backend's snake-case action types, and checks the requested period with the same future-end clamping as DRep Analytics. The backend owns voting eligibility, denominator evidence and per-action averages. No frontend eligibility matrix or action-page tally rows are used. Missing shares and turnout stay null. The seven action types remain visible, including those without a closed action.

A parameter-change pool cell counts only eligible actions returned by the API. An absent pool cell on that type explains the security-parameter condition. Pool snapshot failure makes the first two cards unavailable, but not the committee cards. Current-denominator DRep turnout is disclosed. Unavailable series do not supply figures.

The frame takes an optional `AnalyticsChart.fullWidth` flag; its existing first-card default is unchanged. The first two cards here opt in. `ChartModel.plotHeight: 160` supplies short stacked turnout plots with identical epoch axes and 0–100 percent domains; other charts retain their 256-unit SVG and 320px wrapper minimum. Tables reuse `ChartDataTable`, which measures its container and switches between semantic tables and labelled blocks. Copy controls reuse `ActionId`, including full-value clipboard and failure feedback.

Committee history is clipped to its own source horizon. Terms come from the latest displayed committee epoch, sort by term end and credential, preserve optional names and never invent one. Dates use the configured network epoch calendar, UTC and reader locale. Epochs left are relative to that displayed committee epoch, not the current browser date.

## Verification

```sh
cd frontend
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=6
NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_NETWORK_MODE=mainnet NEXT_PUBLIC_BASE_URL_API=/api pnpm build
DEV_BROWSER_PRODUCTION=1 DEV_BROWSER_WIDTH=1800 NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_NETWORK_MODE=mainnet NEXT_PUBLIC_BASE_URL_API=/api DEV_BROWSER_PATH=/en/analytics/voting-bodies DEV_BROWSER_SPEC=cypress/dev/votingBodiesAnalytics.cy.ts node scripts/test-feedback-browser.mjs
```

The browser suite is also included in the active E2E inventory through `cypress/e2e/Analytics/votingBodies.cy.ts`. It checks four widths in both themes, chart/table reflow, no page overflow, keyboard readings, committee steps, source isolation/retry and serious/critical axe findings. Unit coverage includes API validation, empty types, pool eligibility, full clipboard values, sorted terms, stale cutoffs and shared plot geometry. No chain transactions or live services are needed for fixture checks.

The gateway-backed endpoint serves both action and committee thresholds as percentages (0–100), the same unit as vote shares and turnout. A response with some committee inputs missing still renders the other cards, without substituting zero for missing evidence.

For live Preview acceptance, check whether `COMMITTEE_SNAPSHOT_NETWORK=preview` is set in the backend environment. The committee reader requires that setting, validates the gateway network, and leaves unanswered epochs unavailable. If it is unset, enable it only for Preview through the normal environment configuration and redeploy; this also applies to the shared committee tally reader, so verify committee votes as well as seats and terms. Leave the separate mainnet sign-off gate unchanged.

Translation and linguistic review remain #483. Live-chain verification and native VoiceOver/NVDA acceptance remain #484. Fixture checks are not a production accessibility or numerical-acceptance claim. No new environment variable, migration, secret or deployment job is required. Existing `app-preview`, `production` and `weblate_screenshots` remain human-controlled; no remote CI or deployment is triggered manually here.
