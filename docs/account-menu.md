# Account menu (#281)

Target: `release/2.0.0`. Contract: [wallet and ownership spec, section 10](specs/ui-ux/04-wallet-and-ownership.md#10-govtool-steps-and-the-account-menu).

## State and routes

`AccountMenuProvider` sits inside `GlobalProvider` in the app context, not inside
the header. Selection survives header and route changes, but resets when the
wallet identity/provider changes or the session ends. Nested compatibility
adapters reuse the existing provider. Claims come from the existing account-keyed
query; duplicate signature records yield one choice per DRep ID. Loading and
failed claims never supply choices.

The selected claimed ID, or otherwise the wallet DRep ID, is passed to #280's
`useProfileOwnership`. Only `owner-claimed` shows profile, edit and note actions.
Checking and unavailable never grant owner actions. An owner whose profile is not
claimed sees Claim a DRep profile instead. A signed-in person without a DRep ID
can still reach Claim a DRep profile and their voter page.

Both surfaces use the active provider already propagated from
`AuthenticationService.getActiveProviderName()` through auth/global context.
The hot-wallet display name uses its existing saved wallet ID and the installed
provider's name. A missing name has a neutral message-file fallback; it never
changes the session method or grants ownership. Login-file sessions use the exact
English copy "Signed in with a login file" and "Sign out"; wallet sessions end
with "Sign out / switch wallet". There is no separate switching flow.

Profile choices use SDK menu radios in the dropdown and SDK radios in the mobile
dialog. The selected value has both checked semantics and a visible check. Names
come from the existing cached metadata query, mounted only with the choices;
missing/invalid metadata falls back to the full DRep ID. There is one existing
metadata request per distinct profile, not a new endpoint or backend change.
Full text remains in the accessible name and title while the visible span truncates.

Edit profile uses the existing `useStartProfileEdit(selectedId)` handoff.
Write a note uses the existing note route with an encoded `drep` query parameter.
The note form checks that requested target with the same ownership hook before
submission, including programmatic submission, and uses a target-keyed form and
draft. Switching target remounts the form rather than copying another profile's
text. This client check is an affordance; it is not a new server authorization
boundary. Native note links without the parameter retain their existing behavior.

`WalletInfoCard`, which has no production mount on this baseline, remains an
export-compatible adapter to the shared menu. Its old MUI/Logout implementation
and Emotion exemption are removed. Header, notifications and authentication APIs
are not redesigned here. Desktop and mobile network pills now use the same
configured network value.

## Requirement coverage

| ID | Contract | Tests |
| --- | --- | --- |
| R1 | Shared ownership source and four variants | `useAccountMenu.test.tsx`, `WalletDropdown.test.tsx`, `HeaderControls.test.tsx` |
| R2 | Address, provider/login-file wording, correct network | `WalletDropdown.test.tsx`, `Header/account-menu.cy.ts`, `WalletConnection/cardanoSigner.cy.ts` |
| R3 | Checked profile choices, accessible long-name truncation | `WalletDropdown.test.tsx`, `SliderMenu.test.tsx`, `Header/account-menu.cy.ts` |
| R4 | Profile/edit/note targets, selection lifetime, no signout on selection | `useAccountMenu.test.tsx`, `WalletDropdown.test.tsx`, `SliderMenu.test.tsx`, `Header/account-menu.cy.ts` |
| R5 | Exact final-row labels and existing signout/Connect flow | `WalletDropdown.test.tsx`, `HeaderControls.test.tsx`, `Header/account-menu.cy.ts`, `WalletConnection/cardanoSigner.cy.ts` |
| R6 | Keyboard, Escape/focus, fail-closed ownership | `WalletDropdown.test.tsx`, `SliderMenu.test.tsx`, `Header/account-menu.cy.ts`, existing header/browser suites |
| R7 | Mobile parity and catalog strings | `SliderMenu.test.tsx`, `Header/account-menu.cy.ts`, six-locale header regressions |
| R8 | Selected-note submission and draft isolation | `NewNoteTarget.test.tsx` |

Test files live under `frontend/src/tests/` or `frontend/cypress/e2e/`.
Use Node 26.13.1 and pnpm 12.21.0. Run frontend format, lint, typecheck,
`pnpm test --maxWorkers=6`, icon-bundle and production browser checks as documented
in the frontend README. Browser fixtures use mocked wallets and APIs, never real
signatures, transactions or chain submissions. Quarantine entries are unchanged.
For fixture-only browser retries, the same production artifact may be reused only
after confirming there are no product-source, message, dependency-manifest or
lockfile changes since that build. Keep the same build-time API URL and the
runner's pinned archive fixture; otherwise rebuild.

A modal regression now waits for the scroll-lock invariant instead of assuming
it is applied within a fixed 30ms; its assertions are unchanged.

## Design and acceptance limits

The ticket links account-menu boards `a65ed77d-1058-53a9-b06d-4793ea3a523d`
and `0f5a4740-4b7c-53ea-ac22-2b14c8f081d3` in Penpot file
`567e025f-9099-812e-8008-f346ae1e37b3`, page
`7c27a93d-babd-5bb7-9874-eae83a13726c`. Live API reads timed out in this run.
The tracked specification and historical local board generator supplied wording,
44px rows, existing token roles and selected/truncated-name structure. Current
rendered Penpot parity and font parity are **not verified**.

Preferences belongs to #325; no dead row is added. New keys have English fallback
copy in the other five catalogs, pending #286 translation/community review.
Real Eternl/Lace/Typhon Preview acceptance and native screen-reader testing remain
#287. Browser keyboard/ARIA and automated accessibility checks are not a claim
of complete accessibility conformance. No migration, new environment setting or
infrastructure change is required. Manual `app-preview` and `production` jobs
remain human operations, not part of this implementation.

## Repeat-editor initialization

The update initializer is keyed by the selected DRep, not a once-per-account
latch. Changing target clears published metadata, pending metadata, entity and
workflow progress before the new request starts. Metadata payloads are replaced
rather than recursively merged, so omitted fields in B cannot survive from A.
Claim-owner redirects do not require the legacy `isUpdating` flag. Native update
URLs can use the signed-in wallet DRep when no explicit or restored target exists;
a missing target shows an instruction rather than an endless loading message.
Each load captures its target and generation; late results after selection,
cancellation or account unmount are ignored.

The actual editor is mounted only after a successful target load, keyed by DRep.
It restores only that DRep's typed form draft. Loading/error states cannot expose
the previous form; failed loads have a shared SDK Retry button. The workflow
layout no longer starts an extra delayed load for update pages.

`ownership/profileEditInitialization.test.tsx` mounts the real provider, edit
handoff and editor form. It covers A-to-B replacement and A-only draft restore,
out-of-order responses, failure/retry through the SDK bridge, account changes
restored targets under StrictMode, claim-owner entry without the legacy flag,
native update URLs and a missing target. `Header/account-menu.cy.ts` additionally
opens both edits through the real account menu and actual update route.

This addresses the repeat-editor metadata risk. It does not implement the full
profile-draft store, Blob/image persistence or Save-without-signing requirements
in [#310](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/310), nor
claim real-wallet publication or complete profile-wizard acceptance.
