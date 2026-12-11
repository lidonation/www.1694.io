# Profile signing and publication (#316)

Source: [work item #316](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/316), [profile specification section 8](../specs/ui-ux/06-profiles-and-metadata.md#8-submission-and-recovery-state-machine), release stack decisions in [spec 07](../specs/07-release2-stack-decisions.md). Targets `release/2.0.0`.

## Receipt and recovery contract

`profileOperation.types.ts` defines a versioned, account/DRep/network-scoped receipt. Browser local storage holds only the hosted address, metadata hash, transaction identity, draft revision and timestamps/state. It never holds transaction CBOR, witnesses, signing keys or signatures. A separate account-scoped pointer selects the most recently started operation; the result page does not trust a route hash or the transient edit/claim selection (which the workflow clears on exit).

Unresolved receipts do not expire. Terminal receipts are removed lazily after 30 days. They are device/browser-local: clearing site storage, changing devices or private-browsing loss removes recovery data. Keep the transaction receipt. Browser Web Locks hold one signing attempt per account/network/DRep across tabs; unsupported/denied locks and unreadable/full storage fail closed before submission. Reloaded pre-send work must return to Review and reacquire the lock; a still-open attempt prevents another one.

The existing reviewed Mesh transaction flow handles both connected wallets and unsigned-download/signed-upload signing. It validates wallet account/network/session, expiry and matching transaction body, awaits `beforeSubmit` for fresh ownership/file checks, repeats the wallet/session/expiry guards, then synchronously invokes `onSubmitting` to store the body-derived transaction hash immediately before sending. Ambiguous transport responses retain that original hash. A late response after account/session/draft changes cannot initiate a fresh submission.

## Three independent facts

- Submitted: wallet/node accepted the transaction, or submission response is unknown and the original body hash must be reconciled. No blind retry.
- Confirmed: `misc/tx/:hash/exists` returns boolean `true`, awaited. Its backend consults Blockfrost; `false` also covers upstream errors and is **not rejection/expiry evidence**.
- Published: after confirmation, the current DRep API response's `metadata.hash` matches the submitted file hash. Only then may the exact saved draft revision be retired. Retirement compares a random per-save revision and saved time inside an IndexedDB read/write transaction; it preserves newer, unsaved, other-account and other-DRep drafts.

Poll immediately, then back off at 2, 4, 8, 16 and at most 30 seconds. Requests are bounded at 15 seconds; unchanged results do not alter the status live region or announce background polling. A five-minute confirmation window is a conservative provisional UX threshold, not a mainnet/Preview SLA or evidence of expiry. Unknown status offers Check status, retaining the hash. Confirmed-but-not-indexed continues checking metadata and offers View profile/Refresh.

An explicit wallet/node send rejection offers return to Review/rebuild. The reducer also supports a **verified** expiry/rejection event, but the current API exposes no authoritative later rejection/expiry endpoint; no such outcome is inferred from absence, elapsed time, an exception or stale metadata. An unresolved transaction stays blocked rather than offering a risky retry.

## Verification and boundaries

Durable tests cover reducer transitions, scope isolation, storage failures, locks, awaited confirmation, timeouts, quiet backoff, wrong signed body, callback-before-send, reload/query handling, double press, draft retention and exact revision retirement. `cypress/e2e/WalletConnection/profileSubmission.cy.ts` exercises real result-route reloads, receipt reconciliation, network-aware explorer links, light/dark reflow at 375/768/1280/1536, whole-page axe and overflow. Reuse the local runner:

```sh
cd frontend
PROFILE_BROWSER_SPEC=cypress/e2e/WalletConnection/profileSubmission.cy.ts node scripts/test-profile-edit-browser.mjs
```

The tests use isolated API fixtures and do not broadcast transactions. Real-wallet/real-IPFS/assistive-technology acceptance stays with [#318](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/318); native-speaker approval stays with [#317](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/317). All six catalogs include the new namespace, but draft translations are not community approval. The linked Penpot source request timed out; visual source parity is unverified. No design source, infrastructure, deployment or remote CI is changed by this implementation.
