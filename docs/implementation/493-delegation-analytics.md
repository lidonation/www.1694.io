# Delegation analytics (#493)

Frontend consumes one `GET analytics/delegation` response per network/period through the shared history hook. Runtime validation mirrors `backend/src/analytics/delegation-analytics.types.ts`; money stays decimal lovelace strings until chart conversion. Staked parts are validated with BigInt against the supplied total; no subtraction from voting power. Band edges/order come from `sizeBands`; only ID-to-short-label mappings live in the frontend. The delegator card uses `DelegatingAddressesChart`, as the DReps tab does.

## Verification

- Retained service tests: request period/signal, schema validation and invalid totals/epochs/bands.
- Retained page tests: five cards, response-derived figures, staked-source isolation, paired tables, server band ordering, coverage and missing latest snapshots.
- Cypress `cypress/dev/delegationAnalytics.cy.ts`: 375/768/1280/1536 px, light/dark, keyboard reading, charts/tables, layout overflow, phone bar geometry and axe checks; isolated source failure/retry.
- Run with `NEXT_PUBLIC_NETWORK_MODE=mainnet NEXT_PUBLIC_NETWORK_ID=1 NEXT_PUBLIC_BASE_URL_API=/api DEV_BROWSER_PRODUCTION=1 DEV_BROWSER_WIDTH=1800 DEV_BROWSER_PATH=/en/analytics/delegation DEV_BROWSER_SPEC=cypress/dev/delegationAnalytics.cy.ts node scripts/test-feedback-browser.mjs` in frontend after building with the same network/API environment. Production mode avoids development hot-reloader initialization races.
- Review regressions retain independently missing movement counts/amounts, known zero versus all-unknown movements, full six-decimal ada tables with UTC epoch-end dates, and a staked sentence tied to its plotted epoch without substituting an older key figure. The paired-card wrapper uses a presence marker across both measures, never an address-count sum as an availability gate.
- Run `pnpm typecheck` after `pnpm build` when a previous build exists: both use `.next/types`, and a concurrent rebuild removes those generated files during checking.
- Frontend full format/lint/typecheck/unit/build checks are the local gate. No backend changes, live-chain acceptance or remote CI claim.

## Scope and limits

English feature messages use the established localized fallback hook. Native translations and native screen-reader/live-chain acceptance remain #483/#484. The checked-in Analytics specification is the implementation source. Direct retrieval of the linked Penpot file timed out while streaming a very large document. Existing native renders at revision 3177 (Files `94d7319939164cf5b8992f7b1ac2e8dc`) were then retrieved and the 1280 px light chart board inspected against the implementation. This corrected redundant legends, paired bar colours and row amounts; comprehensive pixel parity is not claimed.

Shared navigation includes Delegation only once its route exists. Production bare-route and shell route registries must include the route; their existing contract tests protect this wiring.
