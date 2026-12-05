# Linked wallets tab (#517)

Target: `release/2.0.0`. Sources: issue #517 and its linked #502, #511,
#516, #518, #521 and #523; spec 17 sections 8, 11–14 and 19; existing
`EntityWalletLinksController` and `EntityWalletLinksService` on the target.
The historical `.claude/docs` constitution/specs are absent; the tracked spec
and AGENTS.md apply. Penpot reads timed out; visual parity is unverified.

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
  public profile and Record data and refetches them; no optimistic publication.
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
