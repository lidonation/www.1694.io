# Wallet account-change contract (#279)

Started 2026-11-27T19:00:39Z. Target: release/2.0.0.

## Requirements and slices

- R1: Browser-wallet sessions observe experimental account/network events and check reward address/network on focus and visibility return. Login-file sessions have no observer.
- R2: Every message signature, transaction signature (including CIP-95 and batch signing), and submission checks identity first. Old references are permanently revoked; an in-flight signature is checked again before its result can be used.
- R3: Invalidation clears authentication immediately through the existing disconnect path and opens the account-changed notice naming the previous stake address. Sign in reopens sign-in; Not now resumes browsing. Network changes show the existing wrong-network state.
- R4: Previously saved drafts must stay isolated by stake address and network, remain on this device, and be available only to their owner. Full interrupted-action and draft persistence UI remains #278/#310; any uncovered draft surface is a blocker, not accepted by inference.
- R5: Real Preview verification: Eternl must pass; record event/fallback and latency for Eternl, Lace, Typhon. Mocked tests are not evidence of real extension behavior.

## Shared contracts

`WalletSessionChange`: reason (`account_changed`, `wrong_network`, `unavailable`), previous stake address, wallet/expected network when known. The auth service publishes it synchronously after revoking the API and clearing local credentials. A guard is bound to one exact API instance, stake address and configured network. It is never re-enabled after revocation.

Events: feature-detected `experimental.on('accountChange' | 'networkChange', listener)` with `off`/`removeListener` cleanup or a returned disposer. Payloads are untrusted; re-read network/reward addresses. CIP-30 account-change error -4 also invalidates. Missing/unreadable identity fails closed. No claim of detecting a wallet change while an extension supplies stale identity; actual Preview tests are mandatory.

## Sources and decisions

Read #279 and all notes; linked #238/#275/#278/#286/#287/#310/#316 and their comments, AGENTS.md, CLAUDE.md, README, CONTRIBUTING, wallet/ownership spec, release stack decisions, existing sign-in implementation and tests, auth providers/service/context, transaction handler, local/IndexedDB draft helpers, and CI config. No .spec or .claude project constitution exists in this fresh release checkout. GitNexus index is older than the checkout (manual call-site verification supplements it). Penpot API timed out; no rendered parity claim. Existing Modal/ui-sdk and design tokens are authoritative.

Question window defaults: preserve existing drafts without rebuilding #278/#310; real configured Preview extensions unavailable unless provided. No change to translations/community-review scope (#286), server-session migration (#288).

## Verification ledger

Implemented against release `80987870`, including the merged #276 CardanoSigner flow. Non-wallet CardanoSigner sessions have no wallet observer (the original ticket calls these login-file sessions).

| Requirement | Retained coverage | Result |
| --- | --- | --- |
| R1 | walletSession.test.ts, walletSessionService.test.ts, walletAccountChange.cy.ts | Events, focus fallback, cleanup, unavailable identity and non-wallet exemption pass with mocks |
| R2 | walletSession.test.ts, walletSessionService.test.ts, walletSignIn.test.ts | All signing/submission entry points guarded; revoked references, pending signatures and failed reauthentication covered |
| R3 | AuthContext.test.tsx, WalletSessionNotice.test.tsx, walletAccountChange.cy.ts, existing wallet/CardanoSigner browser specs | Immediate state clear, recovery, focus and current JSON flow pass |
| R4 | accountDrafts.test.tsx, accountDraftStorage.test.ts, HomeDRepBand.test.tsx, SliderMenu.test.tsx | Text forms and saved metadata are owner/network-scoped; late operations retain their captured owner; published notes clear obsolete drafts |
| R5 | Manual Preview matrix below | Blocked, not substituted by mocks |

### Local verification

Node 26.13.1 (official tarball SHA-256 verified), pnpm 12.21.0: format, lint, application/Cypress type checks, full Vitest suite (722 tests / 99 files), and production build. Lint has zero errors and 189 existing warnings. Electron/Chromium Cypress: 19/19 tests across walletAccountChange, walletConnectWithExtensionsInstalled, and cardanoSigner, using mocked wallet/backend responses on the integrated release. No real signing, submission, remote CI, merge or deployment was performed.

Browser checks cover 375/1280 account recovery and 375/767/768/1280 existing sign-in. Light/dark notice renders were inspected at 375/1280; the modal fits and long stake addresses wrap. Exact build font assets were reused locally when Google Fonts timed out. This is not a Penpot rendered-parity sign-off. An initial cold/HMR run and an incomplete QA snapshot failed; the complete warmed snapshot passed without suppressing errors or enabling retries.

Inline adversarial review used OCR 1.13.13 rules and full diff/call-site inspection, including tests excluded by OCR. The failed-reauthentication authority leak found during review was fixed with a retained regression test. Final code findings: zero. GitNexus could not analyze this isolated checkout; no false claim of a clean graph diff.

### Preview acceptance (must be completed before Ready)

| Wallet | Event or fallback | Detection latency | Outcome |
| --- | --- | --- | --- |
| Eternl | Not measured | Not measured | BLOCKED: no configured real wallet; mandatory Preview pass missing |
| Lace | Not measured | Not measured | BLOCKED: no configured real wallet |
| Typhon | Not measured | Not measured | BLOCKED: no configured real wallet |

No wallet failure follow-up is filed from an unperformed test. If Lace/Typhon actually escape both detection paths, file and link the requested follow-up. This work stays Draft and #279 stays in its existing status.

### Decisions and limits

- Both account and network are checked immediately before sensitive requests, and again after signatures. Submission results are not thrown away merely because the account changed after a submission already started; an account change cannot retract an already-sent transaction. Notice copy therefore says the account change did not send a transaction, rather than promising that nothing has ever been sent.
- CIP-30 cannot distinguish Preview from Preprod using network id 0 alone. A network-change event always revokes even when both networks report 0; the dialog asks the person to check Preview. Without an event, fallback can detect only a changed reward address or network id. Actual extension event support and timing are acceptance blockers, not inferred.
- Draft storage has no fallback to legacy globally keyed data: its owner cannot be established safely. Those records are left intact, not assigned to whoever signs in next. New draft keys use stake address/network; text-form keys additionally include the note/profile identity.
- The account-specific context/subtree remounts at identity boundaries so old async UI cannot populate another account. Async metadata reads/writes/deletions use a key captured by the original account. Text drafts and saved metadata/context stay on the device; local storage failure does not prevent editing.
- File/FileList objects are deliberately not JSON serialized. Complete wizard-reference/signature/file persistence and interrupted on-chain-action resumption remain #278/#310/#316; their full end-to-end restoration is not claimed by the text-draft tests. Re-select unsaved files; verify the complete profile wizard before claiming R4 fully accepted.
- New walletSession/network-event copy is English-first in every locale; community translation/review remains #286. No new environment variables, server endpoints, secrets or dependencies.
- Project automatic issue closing is enabled. Use only `Refs #279`, never closing keywords. The project/instance APIs did not expose a custom closing regex; do not create a separate issue-created branch association. Read back the MR's non-closing relationship and empty closes-issues list if supported.
- Manual release jobs: `app-preview` only when DEPLOY_WEBSITE=true; `production` only on main with DEPLOY_WEBSITE=true. Shared release deployment is human-controlled and unbilled here; no job was triggered. One feature smoke check remains after rollout.

GitNexus detect_changes cannot access isolated checkout (server uses /data/gitnexus/repos); use local full diff/call-site inspection, limitation retained.
