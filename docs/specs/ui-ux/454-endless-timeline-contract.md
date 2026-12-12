# #454 — prototype contract

| | |
| --- | --- |
| Ticket | [#454](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/454) |
| Status | Fixture prototype locally verified; native extension verified at 2506; human approval tracked in spec 07 section 23 |
| Code baseline | release/2.0.0 at 73cecf696d5adc363ef3a662adbef37466e1f451 |
| Design source | [1694.io 2.0](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8) |

Design-only extension of the #329 prototype. Not production code or API verification.
Baseline release/2.0.0: 73cecf696d5adc363ef3a662adbef37466e1f451.
Started 2026-11-29T22:14:38Z. Target: release/2.0.0.

## Requirements / ownership

- R1: Draw loading and failed/retry states independently at either end, retaining the list, at 1280/768/375 light and main dark.
- R2: Shared epoch cursor opens/focuses its heading with Back to latest; explain unavailable epoch fallback. The three position rules were approved by Darlington on 30 November 2026.
- R3: Sticky epoch groups push one another out, start-of-record line, keyboard focus never obscured.
- R4: Scrollable fixture prototype descended from #329: automatic older/newer loads, one in-flight request per direction, prepend anchoring, epoch-aware replaceState, filters reset position, reduced motion, polite completion announcements.
- R5: Pause makes the footer reachable; test pointer and keyboard. No production live feed in this prototype.
- R6: Home No recent activity board, Read me change line; shared loading/failure/heading parts documented for #273; Pulse implementation excluded.
- R7: Spec 07 links to written/read-back boards and describes verified evidence and limitations in the same MR.
- R8: Browser matrix 1280/768/375/320 light/dark: three older and two newer loads, share/reopen, Back, errors/retries, sticky collision, focus and anchoring with native anchoring disabled.

## Locked prototype interface

URL: `?cursor=<epoch>&category=va,d,n&theme=light|dark`. Omit cursor at newest epoch. A cursor must be a plain decimal epoch; anything else is an invalid address that opens latest. Epoch links use this same shape; replacing position never pushes history. Fixtures only; no backend requests. Deterministic test controls live in a labelled disclosure, outside the product UI.

Fixture paging boundaries: newest 594, record start 570; epoch 587 deliberately absent. Open 587 at nearest later epoch 588 with explanatory text. Epoch newer than the record falls back to latest with a different explanation. A page adds two complete nonempty epochs. Pages merge by epoch key and stable event ID. No duplicate headers.

Auto-load sentinels: viewport intersection at either end; one request per direction. A failed end stops until Try again. Pause cancels pending automatic work without clearing content. Keep all fixture entries (bounded 72) rather than virtualize in this design prototype; production retention remains #329/#451 work.

Prepending: capture first visible entry's ID and viewport offset and restore after DOM insert; preserve existing nodes and focused elements. `overflow-anchor:none` on the feed lets the browser check prove the explicit correction. Sticky groups have constant-height headings and scroll clearance for focused links.

## Decisions and provenance

Ticket #454 and every note read through 2026-11-29T22:15Z; related #329/#443/#273/#450/#451 and their notes consumed. Specs 01/02/03/07, AGENTS/CLAUDE, README/CONTRIBUTING and CI read. Referenced .claude constitution/spec directory absent in clean clone. No external project instruction file beside this isolated clone. Original #329 prototype Files 8513db9fab154393a26983bfeca9085e. #443 concurrently owns core Timeline redraw; do not overwrite its boards or core anatomy. #454 adds states after #443's verified read-back, or records the dependency as blocked.

Question window 2026-11-29T22:16Z to 22:21Z; no answer, so the proposals were labelled unapproved and scope kept conservative. Darlington approved the three position rules on 30 November 2026 after the design merged. No production frontend/backend files need changing; ui-sdk migration and live/server rendering belong to #329. Browser-only fixture prototype cannot prove server rendering or a screen reader.

## Native authoring and verification method

The authoring source stays outside the application repository, like the existing Penpot generator. The delivered source bundle contains the deterministic planner and its offline regression checks. The planner takes one saved `get-page` JSON and outputs a native page plan plus a small board manifest; it never writes remotely. It refuses a page already carrying #454 rather than replaying a historical plan. Library colour, typography and component references are retained from the #443 baseline. New paging lines are plain text linked to existing library text/colour styles, not relabelled Button instances. Their shared-part proposal is visible on the sign-off board; no library master is changed.

The initial control update compares the complete current page with its saved input first. Early batches also used whole-page guards. Later additive-only batches use strict global-revision fences and exact object-id-bounded board read-back, followed by a complete final-page comparison. The first interrupted read-back was recovered without replaying its accepted write; gzip/bounded reads avoid repeatedly transferring the roughly 100 MB page. Existing source boards keep their IDs and positions; page 16's English Load older/newer activity buttons become neutral automatic-paging lines. New state boards are additive. Deleting a component deletes its root subtree, not child layers individually. Path translation moves both the shape geometry and its absolute SVG content; moving only the bounding box loses logos and icons. Read-back equality allows only exact IEEE754 binary32 path serialization and unordered `touched` sets; it does not permit a general geometric tolerance. Other pages are never overwritten.

The retained read-only checks are `checks/endless_timeline_design.py` (state matrix, native identities/parent references and visible text bounds) and `checks/render_endless_timeline_design.py` (Penpot's own `render.html`, screenshots and native paragraph fit). The renderer scopes Token authorization to the Penpot API only. It waits until the screenshot object exists and each used computed font family is registered, loads the actual text runs through FontFaceSet, waits for `document.fonts.ready` and two animation frames, and verifies painted Source Sans 3 glyphs through CDP before capturing. A bare status/ready check or a face.load loop over an initially empty registry races font declaration and can capture fallback type. Three render pages limit load while the large file is decoded. Hidden one-pixel semantic annotations are excluded from fit checks; the sticky board is an intentional viewport crop.

The HTML prototype keeps #329's Source Sans 3, Source Code Pro and semantic colour values; the project Noto Sans ada-sign subset is embedded with `unicode-range: U+20B3` (OFL 1.1). No asset request leaves the self-contained file. Keyboard and pointer exit pause loading before focusing the footer. Explicit Retry moves focus to its stable end-status line while the transient control disappears; automatic loads leave existing entry nodes and focus intact. Returning to latest or changing Show removes the opening-position affordance. ResizeObserver refreshes sticky clearance and observer geometry after toolbar reflow; there is no scroll listener for paging.

Final native review corrected two concrete findings: the position boards now describe the retained epoch rather than the original full range; the sticky mobile toolbar resizes the reused Button instance so Pause and Back to latest have separate hit areas. `endless_timeline_design.py` retains assertions for both regressions. All 28 native boards passed paragraph fit/page-error and actual Source Sans 3 glyph checks, with 18 affected boards re-rendered after correction. The three position rules were approved by Darlington on 30 November 2026; shared-part adoption by #273 is not approved.
