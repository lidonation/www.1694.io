# Analytics library contract (#488)

| Field | Value |
| --- | --- |
| Ticket | [#488](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/488) |
| Status | Implemented for review; full-file native validation blocked |
| Code baseline | `release/2.0.0` at `3210f3f5` |
| Design source | Main revision 3347; shared library revision 38 |

Source: [#488](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/488), current spec 11, spec 03, #480, #272 and its generator archive, #544 and #551. Read 4 December 2026. Target: `release/2.0.0`. This is Penpot authoring and retained checks/evidence; no application code changes.

## Locked requirements

| ID | Contract |
| --- | --- |
| R1 | Header with Analytics current, light/dark and desktop/wide; every page-27 header at least 1024 px wide becomes an instance without changed paint. The live page has 280 boards and 125 such headers, superseding the ticket's original 50. |
| R2 | Chart card: title, info, unit, outlined badges, chart/table slot, legend, sentence, source. Fixed-size reusable native components, not application code. |
| R3 | Circle, square, diamond, triangle and ring series marks, 10 px, light/dark. |
| R4 | Charts/Tables view switch, both choices, light/dark. |
| R5 | Outlined Derived and Curated badges, light/dark. |
| R6 | `data-1`…`data-5`, light/dark, alias the existing action-primary, accent-text, status-info, text-secondary and status-success values. Relink chart series fills/strokes without changing values, including rich text if applicable. |
| R7 | Add-only library changes, revision/page guards, exact read-back, no other page-object changes; inventory library consumers before/after. |
| R8 | Penpot native validation and six native before/after renders; record existing findings or failed validation honestly, never substitute structural checks for native validation. |

## Source and adapter

Main file `567e025f-9099-812e-8008-f346ae1e37b3` revision 3345; page 27 `fcecc0ac-8353-511a-a022-864ac5fe99ab`, 110,249 objects. Main page 11 `f88dc44e-ac54-5c7e-9668-f12a7034e4b5`, 5,769 objects. Shared library `ab3a8046-4d50-817c-8009-01b72e8ab66c` revision 37, 983 component records. New canonical assets go on a new `11 Library / Analytics` page there; equivalent local mains/styles are added to main-file page 11. Existing canonical assets stay untouched. Page 27 references the shared library, already linked to the main file. No consumer file is force-synchronized or rewritten.

Penpot RPC JSON, pointer fragments and native WASM renderer are authorized adapters. New native main components follow the persisted component schema and existing `pulse_library.py` geometry/diff helpers. Main-file page 11 is explicitly a mirror for these additions, not a second synchronization source.

No new user journey, application accessibility, translation approval or production parity is claimed. Existing localized strings, typography and shape geometry are preserved. Chart-card template variants are added; only header and chart-colour relinking is required by this ticket. Header localisation is an explicit text override, not a separate component per board.

## Slices and verification

1. Contract and offline regression tests.
2. Deterministic asset planner, colour/instance relinking and guarded authoring/read-back.
3. Native validation, renders, evidence/spec update and inline final review.

Tests must reject changed revisions/pages, changed paint, unresolved references, missing header nodes and unmapped series colours. Six native boards cover Treasury and DReps, both themes, phone and wide. The retained checks run locally; application package builds are not applicable. Remote CI is not checked. Manual jobs `app-preview`, `production`, `weblate_screenshots` are untouched; none is required for this design-only change.

## Guidance and limitations

Read `AGENTS.md`, `CLAUDE.md`, README, CONTRIBUTING, CI and current design-library implementation/contracts. The referenced `.claude/docs` constitution/spec directory is absent; tracked `docs/specs/ui-ux` applies. `/impeccable-design` is unavailable. The preceding #551 contract documents 208 existing shared-library validation findings and a main-file editor crash; attempt native validation anew and retain results. Do not repair unrelated pages to hide this baseline.

A native issue association is unverified: project auto-close is enabled, so no closing workflow or closing keyword is used. Retain `Refs #488` only unless a safe read-back relationship is established.

## Delivery, 4 December 2026

[Draft MR !855](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/855) contains the retained planner, guarded writer, checker, tests and [component/count manifest](assets/analytics-library-components.json). All 26 native variants exist in the canonical shared library and the local mirror: four Header, four Chart card, ten Series mark, four View switch and four Outlined badge. Each file has ten new `data-` styles, with the exact light/dark values of the five code roles. No application tokens or components are changed; #480 owns their application implementation.

The main file moved **3345 to 3346**, then **3346 to 3347** for a bounded correction moving only the 407 new mirror objects clear of existing library boards. The shared library moved **37 to 38**. Existing library objects, components, styles and unrelated pages are unchanged. Page 27 keeps all 110,249 object IDs and exact painted attributes. Its 125 desktop/wide Headers now resolve to the four shared native variants. Localized text is retained as explicit overrides. All 15,733 series fill/stroke references resolve to the new data styles; structural chart backgrounds, grids and hollow-mark backgrounds retain their surface/border roles.

**Open defect from review:** 665 of those references are translucent fills, 530 `band:` fills at 22% and 135 `area under the line` fills at 12%, bound to data styles stored at 100% opacity. Penpot's colour sync copies the library colour's opacity into every referring paint, so the next sync of a data style would make these bands and areas solid and hide the lines and grids behind them. The planner now binds only opaque series paints (15,068), and the checker rejects a translucent paint bound to a data style, so it fails on the current persisted read-back until those 665 fills are unbound in Penpot (or bound to dedicated translucent styles). Neither has been done.

Final review caught overlapping mirror boards. A failing regression test now requires all new mirror families to sit beyond the existing boards; the read-back checker also tests every old/new board pair for overlap. Only new mirror geometry was corrected. Page 27 and every other page pointer were unchanged by that correction, so the checked source-page renders remain valid. Correction work, its re-verification and discarded experiments are excluded from development time.

## Actual checks and limits

- The complete local design suite passes: **97 tests** after review fixes. Black and Python compilation pass. The persisted graph/reference/paint checks passed at delivery; after review they fail on the 665 translucent bindings above. Tests are serial because this offline suite takes less than a second; no application package changed, so application builds are not applicable.
- Six source-board native WASM renders are **6/6 pixel-identical**: Treasury 1280 light/dark, DReps 1280 light/dark, Treasury 375 light and Voting bodies 1536 dark. All **26 canonical variant renders** also succeed. Render success is not a fresh paragraph-fit measurement or accessibility-conformance claim.
- Shared-library native `debug.validate()` returns exactly the same error objects before and after: 96 `invalid-main-instance-name` and 112 `root-copy-not-allowed`, all on pre-existing assets. No new native finding is introduced. Main-file editor validation remains **blocked**: it does not become ready, and its bounded verification process was stopped. Backend writes used `skipValidate:false`; this does not substitute for full editor validation.
- The published library's 65 consumer references have unchanged membership. The 58 other consumers present in the active project inventory have unchanged revisions. Six legacy references are absent from that inventory and return 404; their revisions are not verified. Nothing is force-synchronized or written into other consumers.
- Original source-page painted fields compare exactly. New path mains use Penpot's native float32 coordinate storage. `touched` is compared as a set because the server does not preserve its order; all other object attributes are checked exactly. New styles/components allow only server-generated metadata beyond the requested fields.
- The inline review covers every changed file, using OpenCodeReview 1.13.13 for selection and rules. No executable-code finding remains open. Native validation and inaccessible-consumer gates remain explicit. GitNexus does not index this isolated checkout or the new modules; its empty result is not used as evidence of no impact. Manual dependency review finds no application-symbol edits.
- GitLab's related-MRs read-back includes !855 under issue #488 through its non-closing `Refs`. No closing keyword is used. Remote CI is **not checked**. No manual job is required; `app-preview`, `production` and `weblate_screenshots` remain untouched. The issue stays In Progress while the MR is Draft.

## Evidence and continuation

[Pre-edit snapshots and six baseline renders](https://qm.2lovelaces.io/files?file=e59713a52f9742829069345cf6f5dfbc). [Final persisted read-backs, write receipts, regenerated plan, native validation and renders](https://qm.2lovelaces.io/files?file=a9f434516dab4189b3f44cb7ceaf42bb). These are evidence, not permission to replay writes. Obtain fresh file revisions and page fingerprints before any further edit. The writer is dry-run by default, does not retry mutations, and rejects stale revisions. Its final consumer inventory explicitly records 404 references instead of calling them unchanged.

Keep the MR Draft until the 665 translucent fills are unbound, a full main-file native validation can run and the pre-existing shared-library findings are resolved or explicitly accepted by the maintainer. Native-language review, screen-reader use, prototype execution and application parity are not claimed for this library-only task.
