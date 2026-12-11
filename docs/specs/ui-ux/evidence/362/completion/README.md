# #362 — completion evidence

## Current draft repair

Source is now **r2244**, with 212 exact localized text changes and native removal of their derived position caches. Four working copies passed exact API readback. The [repair record](copy-repair-r2244.json) and [proof manifest](proof-manifest.json) identify the artifacts. Native viewer review: 47 of 54 affected boards (177 of 212 nodes) pass target-text fit; 7 boards (35 nodes) await recapture. This is not a whole-board pass; pre-existing layout findings outside the corrections and editor font fidelity remain open ([visual review record](native-visual-review-r2244.json)). [Layout triage](layout-triage-proposals-r2244.json) proposes fixes for 55 findings on 29 captured boards; none are applied or verified. Nine Groups boards (27 views) have scoped P1 export/render reviews (not a normal-browser or font-fidelity pass). The separate 227-page General audit has no established coverage yet. r2244 is the dated checkpoint; the current reread is original r2245 ([current scoped evidence](current-scoped-evidence-r2245.json)). Human language review/owner acceptance remains open.

[Date checks](date-localization-r2244.json) regenerate 30 applied entries from ISO dates with Intl and preserve non-date wording. The remaining 18 semantic corrections are source-verified drafts, not human certification. Catalog/projection parity covers 304 source keys in five locales; no application messages changed.

## Historical source and scope

The previous native source was frozen at **r2242**: file `567e025f-9099-812e-8008-f346ae1e37b3`, page `fecf267f-5927-5e07-9ba8-3f2bd9a5c13e`. Page SHA256 `6e54927a28c7fbc48dede9167cc87cc0e854e3c01568443c0beb9722d152a54d`. The current r2244 [inventory](boards.json) retains 428 root boards, including 16 retained historical boards and 3 entry/reference scenes. Counts are inventory, not proof that every board passed every test.

- [Source record](source.json), [bounded graph audit](graph-audit.json), [historical record handoffs](historical-handoffs.json).
- [Recipient/role components](funding-components.json), [canonical S09 components](canonical-components.json), [existing no-active Header bindings](footer-header-components.json). Component creation manifests are provenance; current dependency hashes are in the validation manifests.
- [Design-copy catalogs](design-catalogs.json):304 keys per locale, no missing/conflicting values. Not runtime catalogs or production seeds. [Numeric localization](numeric-localization.json):74 checked DE/VI conversions preserve values. Authored titles remain as written.
- [Final140-board QA index](qa-final-index.json) and [historical board/master/style hashes](historical-board-hashes-r2239.json); [current board hashes](final-board-hashes.json).

## Native evidence

- [groups-362-r2239-native-140.tar.gz](https://gitlab.2lovelaces.io/-/project/13/uploads/6dfe0562ac8e6de556b9e5135589cd2b/groups-362-r2239-native-140.tar.gz) — SHA256 `75a00196989ab2eb31c6eb5dbad1b2855f3a9a918aff284f9e5367c5369b1aaf`; authenticated upload read back byte-for-byte.
- [groups-362-r2239-visual-review.tar.gz](https://gitlab.2lovelaces.io/-/project/13/uploads/36f69f36d0f5e38bbe46cca800a4d5d1/groups-362-r2239-visual-review.tar.gz) — SHA256 `d62105d2cebf9a68b62bb6a7778e6b53bb6b8b1b52fc25b4a5d8928b28c573bd`; authenticated upload read back byte-for-byte.
- [groups-362-r2226-consistency-37.tar.gz](https://gitlab.2lovelaces.io/-/project/13/uploads/9b603751b3b3444f2d2872a4e696b7fa/groups-362-r2226-consistency-37.tar.gz) — SHA256 `582e71daf24082cf5a5b5c3adc9fefc2c1fdef41156f039c68638c29ea7becbe`; authenticated upload read back byte-for-byte.

The r2239 run exported 140 boards: 128 locale/control boards, 8 English desktop/wide samples and 4 wide-dark historical-record references. Native full-height captures, settled fonts, decoded SVG images and two animation frames were required. Zero asset failures, text-overflow flags or dimension mismatches; 15 physical navigation checks passed. Changed-region sheets covered all 140, with larger individual views for difficult cases. This is not production accessibility certification.

The earlier r2226 consistency run covered 37 affected boards and 11 physical clicks. Its original source/styles and exact test scope are recorded in [the report](qa-consistency-r2226.json), not silently promoted to a later-revision full pass.

A further 116 header-reference exports matched frozen source and passed automated checks, but 26 board headers (130 cached navigation text nodes) showed serif rendering despite Source Sans3 content. Those captures remain failed typography evidence. The [r2240 repair](cache-chinese-validation.json) clears 170 stale text caches across 34 headers without changing content, geometry or style; 35 native rerenders and actual header/full-page review passed. The [exact ID delta](cache-chinese-delta.json) also adds one full Chinese 375 dark directory visual.

### Final cache parity closure

The [final r2242 report](final-native-2242.json) and [exact delta](final-delta-2242.json) supersede the incomplete header-only repair. Body/footer caches were also invalidated, with no content/font/style/library change. Two tablet paragraphs and the Home reference title needed measured-height corrections after the actual font rendered. The clean71-board package uses the three corrected retakes; zero remaining overflow/assets failures.

- [Final native71 archive](https://gitlab.2lovelaces.io/-/project/13/uploads/94fde27fc2ca270239cd9c02f3781898/groups-362-r2242-native-final-71.tar.gz) — SHA256 `261058f49fec1aa45c2ca19038ef984747f234e71c55852a3d766a95c82a66de`, upload read back byte-for-byte.

## Honest coverage boundaries

- Japanese has full dark default-page families. Chinese 375 dark includes one full default directory visual and an earlier control specimen, **not a full dark detail-family matrix**.
- Original-file native journey adapters pruned unrelated boards while retaining tested shapes, geometry and interactions unchanged. Ordinary optimized-copy browser checks are separate evidence; no full-monolith viewer performance pass is claimed.
- Historical record references preserve viewport/theme; Back returns to the actual caller. Canonical group-name links are English-reference fallbacks. These are not proof of production locale/query routing.
- Fourteen original cross-size mandate edges are documented reference handoffs. Derived copies may duplicate those references while retaining their1280-source visual identity; this is not a claim of responsive S14 screens.
- Entity profile URLs are gated on #364. No group wallet-claim flow is added. Real cycle dates, role/source mappings and participation links must be verified before production publication.
- No application code, tokens, generated CSS, migrations or production data changed. 320 px reflow,200% zoom, keyboard/screen-reader operation and implementation parity require implementation tests. Human/native-language signoff is not claimed.

## Repeatable verification method

Use compact `get-file` metadata with supported features; read actual content with `get-page` and explicit `page-id` (plain `id` can select another page). `object-id` can prune a render read to specified board trees. Guard every source write by live revision/version, preserve unrelated page pointers and read back hierarchy/targets. JSON nested geometry/interactions require typed `add-obj` replacements; names-only changes can use `mod-obj`. Translate both SVG paths and geometry, and invalidate copied text positions when changing text/geometry.

For native exports use Penpot's own `render.html?route=objects` renderer, authenticate API/assets, set viewport to the full board dimensions before capture, await fonts and image decoding, and inspect actual images. Bounds checks alone cannot establish font correctness, hierarchy or working interactions. Compare board trees **and referenced master/style dependencies** before retaining older evidence. Block `update-file` during browser inspection. Verify native destination DOM identity: the viewer can retain its entry `frame-id` while navigating by `index`.

GitNexus `detect_changes` returned no changes in its indexed workspace. This API-authored documentation overlay was not staged there, so that result is not a symbol-impact proof for this MR. Commit paths, JSON validity, links and specification consistency are checked independently.

## Native runtime typography caveat

Read-only SVG export DOM inspection, separate from default WASM viewer/editor checks, found cached text without a valid font-family declaration (computed Times New Roman), despite Source Sans 3 in source content. The numeric family name is serialized without CSS quoting: an ephemeral DOM correction restored all 80 tested fallbacks, with zero source writes. Fresh uncached rendering uses the intended family, but native auto-caching may reproduce the fallback. Cache invalidation is not a permanent runtime repair. Keep this SVG export-path limitation explicit; do not infer default WASM viewing failure from it or alter the design font to conceal it. The export/probe adapter used the public configuration as a shim because `config-render.js` returned 404; ordinary viewer/editor access did not use that shim.

## Runtime localization projection

Only design evidence catalogs are changed. `frontend/messages/{en,ja,sw,zh,de,vi}.json` remain unchanged. The [proposed key projection](runtime-key-projection.json) explicitly maps all304 source strings and translations to deterministic `groups.copy.*` keys and the intended application paths. It is not imported by runtime code. Implementation must review semantic naming, pluralization, interpolation, authored-title exceptions and consumers, then install reviewed keys. No application localization is implemented by this MR.

## Optimized browser handoff

Use the [complete native index](optimized-index.json) and [final Groups image review](optimized-native-review.json). The index contains actual View/Edit URLs and the separate Chinese visual-only page. Ordinary app checks used unmodified responses and the default renderer configuration; scoped source exports and the SVG diagnostic are not substituted for those checks. Early blank/fallback captures remain failed evidence, followed by reviewed settled retakes. Heavy loads can still take roughly 100 seconds. Both originals are retained; these copies are not auto-synchronized.

The replaced malformed library was retired only after all 59 consumers used the clean library and the old usage count reached zero; its only residual relation was an already-retired test pilot. Cleanup proof: Files `c6e5e30f29e544b9ba142a3b487531ef`. No original design was deleted.
