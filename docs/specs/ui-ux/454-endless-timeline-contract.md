# #454 — prototype contract

| | |
| --- | --- |
| Ticket | [#454](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/454) |
| Status | Fixture prototype locally verified; board extension and human approval tracked in spec 07 section 23 |
| Code baseline | release/2.0.0 at 73cecf696d5adc363ef3a662adbef37466e1f451 |
| Design source | [1694.io 2.0](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8) |

Design-only extension of the #329 prototype. Not production code or API verification.
Baseline release/2.0.0: 73cecf696d5adc363ef3a662adbef37466e1f451.
Started 2026-11-29T22:14:38Z. Target: release/2.0.0.

## Requirements / ownership

- R1: Draw loading and failed/retry states independently at either end, retaining the list, at 1280/768/375 light and main dark.
- R2: Shared epoch cursor opens/focuses its heading with Back to latest; explain unavailable epoch fallback. Three proposed rules remain unapproved until Darlington answers.
- R3: Sticky epoch groups push one another out, start-of-record line, keyboard focus never obscured.
- R4: Scrollable fixture prototype descended from #329: automatic older/newer loads, one in-flight request per direction, prepend anchoring, epoch-aware replaceState, filters reset position, reduced motion, polite completion announcements.
- R5: Pause makes the footer reachable; test pointer and keyboard. No production live feed in this prototype.
- R6: Home No recent activity board, Read me change line; shared loading/failure/heading parts documented for #273; Pulse implementation excluded.
- R7: Spec 07 links to written/read-back boards and describes verified evidence and limitations in the same MR.
- R8: Browser matrix 1280/768/375/320 light/dark: three older and two newer loads, share/reopen, Back, errors/retries, sticky collision, focus and anchoring with native anchoring disabled.

## Locked prototype interface

URL: `?cursor=<epoch>&category=va,d,n&theme=light|dark`. Omit cursor at newest epoch. Epoch links use this same shape; replacing position never pushes history. Fixtures only; no backend requests. Deterministic test controls live in a labelled disclosure, outside the product UI.

Fixture paging boundaries: newest 594, record start 570; epoch 587 deliberately absent. Open 587 at nearest later epoch 588 with explanatory text. Epoch newer than the record falls back to latest with a different explanation. A page adds two complete nonempty epochs. Pages merge by epoch key and stable event ID. No duplicate headers.

Auto-load sentinels: viewport intersection at either end; one request per direction. A failed end stops until Try again. Pause cancels pending automatic work without clearing content. Keep all fixture entries (bounded 72) rather than virtualize in this design prototype; production retention remains #329/#451 work.

Prepending: capture first visible entry's ID and viewport offset and restore after DOM insert; preserve existing nodes and focused elements. `overflow-anchor:none` on the feed lets the browser check prove the explicit correction. Sticky groups have constant-height headings and scroll clearance for focused links.

## Decisions and provenance

Ticket #454 and every note read through 2026-11-29T22:15Z; related #329/#443/#273/#450/#451 and their notes consumed. Specs 01/02/03/07, AGENTS/CLAUDE, README/CONTRIBUTING and CI read. Referenced .claude constitution/spec directory absent in clean clone. No external project instruction file beside this isolated clone. Original #329 prototype Files 8513db9fab154393a26983bfeca9085e. #443 concurrently owns core Timeline redraw; do not overwrite its boards or core anatomy. #454 adds states after #443's verified read-back, or records the dependency as blocked.

Question window 2026-11-29T22:16Z to 22:21Z; no answer, so proposals are not approved; default conservative scope and explicit proposal labels. No production frontend/backend files need changing; ui-sdk migration and live/server rendering belong to #329. Browser-only fixture prototype cannot prove server rendering or a screen reader.
