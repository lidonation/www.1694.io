# Header dropdown contract (#257)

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
