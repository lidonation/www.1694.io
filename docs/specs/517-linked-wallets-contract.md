# Linked wallets tab (#517)

Target: `release/2.0.0`. Sources: issue #517 and its linked #502, #511,
#516, #518, #521 and #523; spec 17 sections 8, 11–14 and 19; existing
`EntityWalletLinksController` and `EntityWalletLinksService` on the target.
The historical `.claude/docs` constitution/specs are absent; the tracked spec
and AGENTS.md apply. The full-file Penpot read timed out; object-scoped get-page reads succeeded for all five linked boards. Native renders from the design handoff were inspected; exact pixel parity remains unverified.

## Requirements and slices

- R1: The manager-only tab has a no-permission/no-attribution lead, loading,
  retry and optional-linking empty state. No private controls or data for others.
- R2: Seven states have words and distinct marks. Active rows reuse LinkedWallet;
  pending shows issue/expiry, failure its explanation, ended date and reason.
- R3: Choose-action Modal reads only tied actions from the private API and shows
  title, return address, kind and one method. #518/#521 are not implemented;
  unavailable methods have no signing button. Continue/Prove again/Start again
  remain descriptive unavailable actions, not dead buttons.
- R4: Last choice opens the existing private dispute form with wrong_attribution
  selected. A person reviews before anything is published; no new review API.
- R5: Withdraw Modal explains removal and permanent date/reason Record entry;
  requires a nonblank reason (max 1000, backend control-character rules).
  Cancel announces Nothing was changed. A successful response removes cached
  Record snapshots, refreshes the public profile from the API, and refreshes the Next router cache; no optimistic publication.
- R6: Dialog title focus, containment and return; 375px German wrapping, large
  targets, semantic names, and all interface text in locale catalogues.
- R7: Requests use cookies, no-store, bounded timeout, strict response parsing,
  and cancellation. Identity/session changes unmount private state and cannot
  restore it via stale requests or cached data.

Contract slice: this document, frontend Zod boundary, private read/withdraw helper.
Presentation slice: rows, chooser and withdraw dialogs, catalogues.
Integration slice: route gated by server-backed EntityOwnerAccess, cache/session
regressions and real-browser checks. No schema/env/chain changes or deployments.

## Wire contract

`GET /entities/:slug/wallet-links` -> `ManagedWalletLink[]`.
`GET /entities/:slug/wallet-links/actions` -> `WalletLinkActionOption[]`.
`POST /entities/:slug/wallet-links/:uuid/withdraw` with `{reason}` -> ended
`ManagedWalletLink`, HTTP 200. Field names and enums match backend's
`entity-wallet-links.contract.ts`; signed_message_offline renders as Signed
message, signed offline. Chain values and user text are never translated.

The frontend fails closed on malformed/inconsistent state or denied reads.
A withdrawn response must match the requested ID and state before success.

## Design comparison and intentional differences

Read 5 December 2026: the five issue-linked board subtrees via get-page. Inspected
native `linked-wallets-1280-light` and `withdraw-a-link-1280-light` from the
2 December handoff (Files 62d0bc11685047b789feff97a25ddaf2). Main card column
is 860px maximum; cards use the existing raised surface; Modal preferences sizing
provides 560px desktop and 16px phone gutters, h2 title focus and stacked actions.
Shared LinkedWallet gained optional header/children slots so active manager rows
are one card, without changing public callers. Pending/ended addresses use the
same copy control. Phone controls are at least 44px.

Unlike the completed-flow boards, #517 explicitly prohibits unshipped signing
buttons. Therefore unavailable Continue/Prove again/Start again are explanatory
text. Confirm withdrawal is distinct from its trigger for unambiguous automated
interaction. The reason is multiline and the full address is visible in the
dialog. These are safety/content adaptations, not a claim of pixel equivalence.
Translations are drafts; native-speaker/Weblate review remains #523. Live wallet
and native screen-reader acceptance remains #524. No new gateway/chain read.

## Local verification method

`pnpm --dir frontend test --maxWorkers=6`, format, lint, typecheck and build.
Browser fixture (omitted from production by `.dev.tsx`):
`DEV_BROWSER_PATH=/en/dev/entity-wallets DEV_BROWSER_SPEC=cypress/dev/entityWallets.cy.ts NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_BASE_URL_API=/api node scripts/test-feedback-browser.mjs`
from frontend. It exercises six locales at 375px and 1280px dark with real Tab
and Escape, focus return, overflow/44px targets and an axe dialog scan.

Google Fonts timed out on a later dev compile. For that verification only,
Next's NEXT_FONT_GOOGLE_MOCKED_RESPONSES test hook served the actual font-face
blocks and matching WOFF2 bytes already downloaded by the successful normal
production build. No substitute fonts, source changes or fake binary data were
used. The disposable cache grouped @font-face blocks by family, expanded their
media URLs to local copies, and returned that family's CSS for each requested
Google CSS URL. No font cache or test-hook setting is shipped.

The backend's existing wallet-link HTTP suite also ran against isolated local
PostgreSQL and Redis: cookie/session deny paths, valid real CIP-8, atomic
withdrawal/public exclusion and permanent Record reason. No real wallet,
network transaction, remote infrastructure or deployment was used. Full service
suites keep their pre-existing opt-in skips; no tests were weakened.

## Review regressions

Ownership checks do not automatically refetch on reconnect, so a connection
recovery cannot unmount the withdrawal dialog and discard its public reason.
After a successful withdrawal, cancel the matching private-list read before
applying the receipt: an older response must not restore the linked state.
The component and route suites cover both cases with delayed responses.
