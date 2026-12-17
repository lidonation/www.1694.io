# Header dropdown contract (#257)

This is the #257 delivery snapshot. The current account-menu source, profile
selection, legacy adapter and acceptance limits are recorded in
[Account menu (#281)](account-menu.md).

Target: `release/2.0.0`; baseline `813a22cf` includes #256. Source: shell
boards on Penpot page `07 Shell`, light `eb2b67a5-80bf-428e-aa03-564fc374cfb8`
and dark `c82dfce7-16bc-4401-9ff3-aaf80aabf194`, inspected 25 November 2026,
and specs 03 §4.3 / 04 §10. Authentication and notification endpoints stay unchanged.

| Requirement | Contract |
| --- | --- |
| R1 | Signed-out wallet menu: no-wallet message, network, exactly one Connect wallet action opening the existing login modal. No wallet list or newcomer link. |
| R2 | Connecting wallet trigger is busy; connected trigger has a non-colour status/name and shortened address, Connected and network in the menu. |
| R3 | Only positively verified owners see My DRep profile, Edit profile and Write a note; non-owners see Claim a DRep profile and My voter page. Links use existing localized workflows. |
| R4 | Last row calls existing disconnectWallet; wallet sessions read Sign out / switch wallet, login-file sessions Sign out. Failures remain recoverable. |
| R5 | Notifications reuse the existing query: signed out, loading, error/retry, empty/all-read, and items, with signed-in unread count. Archived records are excluded. |
| R6 | Mark all read uses existing per-notification read endpoint and refetches; mutation failures are visible/retryable. Existing per-item read/unread actions remain. |
| R7 | UI SDK supplies dismissal, keyboard and focus restoration. Popups align to the trigger's end, fit narrow screens, use shared tokens and message-file copy in all six locales. |
| R8 | Remove SliderMenu only when unused. It still mounts as mobile navigation; #258 owns its replacement. |
| R9 | Preferences entry belongs in both menus, with the dialog from #325. No dialog exists on the baseline; this integration is deferred rather than shipping a dead action. |

Wallet ownership is an affordance, not an authorization boundary: existing server and
workflow checks remain authoritative. Multiple-profile selection remains #281. Use
the first claimed profile as the current candidate, falling back to the wallet DRep.
Only `useGetOwnership().ownership.result === true`, with no loading/error state,
may expose owner actions. Never infer ownership from connection or claim presence.

`WalletDropdown` replaces the header's inline/legacy connected-card usage.
`NotificationDrawer` keeps its module identity for compatibility, but becomes a
UI SDK popover because its content includes a list and independent actions, not a
composite menu. The wallet actions use a UI SDK menu. The query adds `isError`
without changing its key, enabled condition, fetch function, or other return fields.

## Verification and integration limits

The target remained `813a22cf3926f27b802b933cb834515ca62a6b89` at the final
read-only GitLab check. #256 is already merged; no dependency branch merge was
needed. No authentication, session storage, notification endpoint or backend
behavior was changed.

The current GlobalProvider initializes `user.signatureData.currentSignatureId`
to null and has no assignment that populates it. A connected session without this
identity gets an explicit session-unavailable notice, never a request with a guessed
recipient or a misleading Connect action. Live signed-in notification delivery is
blocked on this existing data/auth integration; query-state tests use explicit
recipient fixtures. Do not mark #257 complete on these tests alone.

An all-read inbox shows the caught-up message above its read items, so each
keeps Mark as unread; Mark all read appears only while something is unread.

Preferences is not rendered until #325 supplies a functional dialog. #281 owns
multiple-profile selection and the full account-menu variants. The legacy
SliderMenu and WalletInfoCard remain mounted by mobile navigation; #258 owns that
replacement, so neither is deleted. Only their header-specific paths go: the
`renderTrigger` slot and `HeaderTrigger` types, and the orphaned
`SingleNotification` item. The two existing WalletConnection browser
specs remain in the baseline quarantine for obsolete modal selectors and a real
wallet requirement (#287); no real-wallet connection is claimed here.

Unit verification: `pnpm exec vitest run --maxWorkers=6` (503 tests), `pnpm format`,
`pnpm lint` (348 pre-existing warnings, no errors), `pnpm typecheck`, `pnpm build`,
and `pnpm test:icons-bundle`. NotificationDropdown tests supersede the obsolete
notification presentation test in HeaderControls, which now covers the legacy
mobile wallet card.
Browser coverage lives in the header suite (`cypress/e2e/Header/header.cy.ts`);
the dedicated dropdowns spec was retired. Enter uses trusted CDP text events because Cypress 16.3.0's
`cy.press(ENTER)` emits keydown/up without the text event needed for a native click.
This test-harness correction adds no product keyboard handlers. Screenshots use
viewport capture to avoid capturing the entire long CIP page.

Copy in German, Japanese, Swahili, Vietnamese and Chinese is draft translation,
not community-approved copy. Penpot structure and copy were inspected through its
API; full rendered design-to-implementation parity and real signed-in browser
states are not claimed. Remote CI is not checked. Manual app-preview and main-only
production promotions remain untouched; no deployment is part of this work.
