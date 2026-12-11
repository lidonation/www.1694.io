# Shared Pulse activity library — #551

| | |
| --- | --- |
| Ticket | [#551](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/551) |
| Status | Implemented in Penpot, 4 December 2026; full-file verification gates remain open. Draft [!851](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/851) |
| Code baseline | `release/2.0.0` at `587974010abb8fec175bd4b4f30a3b7e35c382d6` (final target integration; original source snapshots precede this code-only merge) |
| Design source | Optimized shared library and Pulse; current Home and Timeline in `1694.io 2.0` |

## Authority and sources

Darlington approved exclusive editing until #551 finishes on 4 December 2026.
He approved these sources, a branch and one MR targeting `release/2.0.0`, without merging.
The older optimized Home and Timeline copies are deliberately out of scope.

| Role | File | Page | Initial revision |
| --- | --- | --- | --- |
| Canonical library | `ab3a8046-4d50-817c-8009-01b72e8ab66c` | New `11 Library — Pulse and activity` | 35 |
| Pulse | `2d587c4e-4c2a-80b4-8009-0a4ab1860adc` | `5640230f-9eb0-5cde-bfcb-46aa5c5653c8` | 58 |
| Home | `567e025f-9099-812e-8008-f346ae1e37b3` | `b74846ca-74d3-5ca1-809b-77dd6cf50c45` | 3342 |
| Timeline | Same main file | `f50c718d-933a-517e-8668-9d0c7e74a4a8` | 3342 |

`11 Library` in the main file is no longer the source for these new parts.
The optimized shared library is canonical. Existing library components and unrelated pages are preserved.

## Requirements

- **R1 — Assets:** native main components in both themes for epoch headings (current/count options), vote/note/delegation entries (DRep/time options), delegation bundles (closed/open), live bar (five states), waiting control (plural/singular/latest), end line (loading/failed/start), figure cards (wide/row) and labelled vote bars.
- **R2 — Pulse:** relink all named parts on all 127 boards, retaining board IDs, visual geometry, content, typography, interactions and paint.
- **R3 — Home:** relink the current Recent activity presentation, without changing its seven-entry rule or adding filters/bundles.
- **R4 — Timeline:** relink the named parts on Timeline boards, including endless-scroll states; do not touch Votes, Impact or rationale boards.
- **R5 — Note surface:** add light `#EEE5E4` and dark `#1B151B` as `surface.note`, and bind matching note fills without changing their appearance. This is a Penpot colour proposal, not a change to application tokens.
- **R6 — Safety:** compare revision and page fingerprints immediately before each write, send `revn`/`vern`, read back, and stop on unexpected drift. The exclusive-edit agreement is necessary: Penpot accepts stale revisions, so a client preflight alone is not atomic.
- **R7 — Verification:** native validation, before/after native renders and text fit, actual-instance counts, original Pulse/Timeline checks, and scratch library-propagation evidence. Missing checks remain explicit, never inferred from metadata.
- **R8 — Handoff:** record actual component IDs/counts/revisions and exceptions in the specs; one MR; no application code, merge, deployment or manual CI trigger.

## Locked representation

The library uses Penpot components v2: main-instance frames on its own page, native variant containers, component records with `mainInstanceId`/`mainInstancePage`, and copies with `componentId`, `componentFile` and shape references. Stable deterministic IDs make the offline plan auditable, not permission to replay it over a changed source.

Variants preserve the existing presentation differences rather than silently redrawing old boards. Text and geometry overrides are explicit. Content-only text overrides must not freeze the source style. Existing nested Badge/Link components remain linked; all new activity families share the same library.

A migration plan records the exact source-file revision, page fingerprint, affected boards, original parts, native components and verification receipts. It is generated offline from fresh snapshots; applying it requires the exclusive-edit agreement and unchanged baselines. There is no unattended retry after an uncertain write.

## Slices

1. Inventory, deterministic extraction and preservation tests (R1–R6).
2. Add library components/colours and validate them (R1, R5, R6).
3. Relink Pulse, Home, Timeline with per-page guards and native evidence (R2–R4, R6, R7).
4. Review, counts/specs, pushed MR and closeout (R7, R8).

## Guidance consulted

Ticket and notes for #551, #273, #488 and #451; specs 03, 07 and 12; existing native render and Timeline checkers; `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, README and CI configuration. The referenced `.claude/docs` constitution/spec directory is absent from this checkout; current tracked specs apply. `/impeccable-design` is not available. This is reuse-only design authoring, not a new product flow or an accessibility-conformance claim.

## Actual write/read-back

The canonical library moved from revision **35 to 37** (initial addition at 36, bounded scope correction at 37), Pulse **58 to 59**, and the main file **3342 to 3343** for Home, then **3343 to 3344** for Timeline and **3344 to 3345** to restore header layers. Each write had an unchanged revision/page fingerprint preflight, `skipValidate:false`, and an exact structural plus paint read-back. Existing library pages, component records and colours are unchanged. Only two new Penpot colours, one new library page and 635 native component records were added to the library.

| Family | Pulse | Home | Timeline |
| --- | ---: | ---: | ---: |
| Epoch heading | 133 | 50 | 229 |
| Vote entry | 214 | 100 | 259 |
| Note entry | 79 | 25 | 141 |
| Delegation entry | 107 | 50 | 174 |
| Delegation bundle | 14 | 0 | 68 |
| Live bar | 127 | 0 | 0 |
| Waiting control | 42 | 0 | 3 |
| End line | 32 | 0 | 27 |
| Epoch figure card | 273 | 0 | 0 |
| Labelled vote bar | 126 | 0 | 445 |
| **Total** | **1,147** | **225** | **1,346** |

These are **2,718 linked activity parts**, excluding the existing Header/Footer/Badge/Link instances. Counts by exact native component ID and all variant properties are in [the component manifest](assets/pulse-library-components.json). The affected coverage is 127 Pulse boards, 25 Home boards and 95 Timeline boards. Home loading/error/no-activity boards without these parts are unchanged. Votes, Impact and rationale boards on page 16 are unchanged.

## Verification and limits

- Actual source read-backs pass graph integrity, component reference and original-paint preservation checks. All original painted shapes retain their IDs and explicit visual attributes; new heads are transparent, unclipped frames.
- `pulse_boards.py` passes the complete promised matrix. `timeline_boards.py` passes on the actual relinked page: 104 boards, 223 recounted epochs, 16,021 text objects and 10 checked links. The endless-Timeline checker passes after its manifest's object counts are updated to include the new component frames; its behavioural/text assertions are unchanged.
- Native `debug.validate()` initially returned no errors for Pulse at library revision 36. Final revalidation stalled while loading native library assets; it is not counted as a clean final audit. It returns no errors on the new library page, but the complete shared library reports **208 findings on untouched pre-existing pages**: 96 `invalid-main-instance-name` and 112 `root-copy-not-allowed`. Full main-file native validation crashed the browser. The native backend accepted all three source-page writes with validation enabled; that is not claimed as a successful full-editor file audit.
- The scratch library and three-board scratch consumer each returned no native validation errors. The three scratch consumer renders were pixel-identical before title-colour probes.
- Native Manage library / Updates propagated changed title colours to Pulse, Home and Timeline scratch copies, with no changed wording or painted geometry. **The three corresponding native variant mains were edited separately.** Native sibling variants do not inherit an edit from one another; this is not the recommended single-main, cross-variant propagation proof. Existing font/layout differences are deliberately preserved, not silently normalised. A single shared title-style edit remains a separate acceptance limitation.
- The native SVG exporter omits the typeface on some saved text, so native **WASM canvas** renders are used for visual parity. A fresh DOM paragraph-fit check is unavailable in this canvas renderer. Saved native glyph metadata has 13 existing overflow flags and 19,707 text objects without cached layout across the baseline; no new fit or WCAG conformance claim is made from those caches.
- All 256 before renders and the first complete after-render set are retained. The first after set is **256/256 pixel-identical**. Final review restored 93 transparent header wrappers that were too broadly selected and removed ten unused new mains. The final bounded recheck is **93/93 pixel-identical**. Together with 163 byte-identical unchanged subtrees from the first render set, this covers all 256 checked boards after the final writes. The nine empty/loading Timeline boards with no in-scope activity parts are now unchanged.
- Human design review, screen-reader use, native-language review and production/application parity are not claimed. No application package, environment, deployment or CI configuration changed. Remote CI is not checked. No manual pipeline job is required for this design-only MR.

## Evidence and continuation

[Pre-edit snapshots and offline plan](https://qm.2lovelaces.io/files?file=a2bfe8afed1947c5bf66e785a973821f) and [all 256 native before renders](https://qm.2lovelaces.io/files?file=a8f3cdcf70c24b799c0d975543828fcb) are durable. These snapshots are evidence, not permission to replay source writes. Always obtain a new exclusive-edit window and fresh revisions for a later editing run.

The MR remains Draft while the recorded full-file validation and exact cross-variant propagation gates remain unsatisfied; #551 is not closed or moved to In Review. Fixing legacy library findings, redrawing existing typography or repairing the large-file editor is not silently folded into this ticket.

## Scope correction

Final review found that a positional sequence could include a profile participation bar and its following Profile tab in the labelled-bar family. A failing regression test now rejects that sequence by requiring aligned label/value and track geometry. Ninety-three header wrappers were removed, all their original leaf attributes restored, and ten unused mains created by this run were removed. The original shared-library pages and component records remain unchanged. The final count is 635 native mains and 2,718 activity parts. This correction and its extra verification are not billed.

The first [complete native after-render set](https://qm.2lovelaces.io/files?file=ef85c2e5df3046298eb4da81eba53a53) proves pixel identity on 256 boards before that metadata-only correction. The [final native recheck](https://qm.2lovelaces.io/files?file=562b8cbd1b6d4ab9acddb59b34c09739) is 93/93 pixel-identical. An actual source audit confirms the other 163 rendered subtrees are byte-identical to their first checked state; all final activity references resolve in the persisted library. The final linked-part coverage is 247 boards, with nine restored-only boards also checked.

## Review and release boundary

The inline final review covers all twelve changed files using OpenCodeReview 1.13.13 for file selection/rules. Nine executable/spec files are reviewed directly; three generated manifests have count, variant, native-ID and scoped metadata checks. The overly broad Numbers selector was fixed with a failing-then-passing regression test. No executable-code finding remains open; the three acceptance gates above do. The 69 local design tests, Black, compilation, actual read-back checkers and native pixel comparisons pass. No application package build or deployment is required or claimed.

A follow-up review on 4 December 2026 hardened the offline tooling without changing its output. The planner rejects path commands it cannot translate and a missing plural Waiting control. New objects are no longer assigned twice, which shrinks the library change list from 31.1 MB to 16.4 MB. `check_pulse_library.py` rejects a plan generated from other snapshots. `render_pulse_library.py` validates board IDs, fails fast without a token and keeps its failure gate under `python -O`. Re-running the planner on the retained pre-edit snapshots reproduces the same 635 mains, 2,718 parts and page/library objects. The checker passes, and 78 local tests pass.

## Closeout artifacts

[Interactive implementation/review handoff](https://qm.2lovelaces.io/files?file=6677a9f5778e4d48b79555f5a8deb081), [final authoring receipts and read-backs](https://qm.2lovelaces.io/files?file=2c0fee19c00244d19d5f0a0fc8ef183c), and [final 93-board native recheck](https://qm.2lovelaces.io/files?file=562b8cbd1b6d4ab9acddb59b34c09739). The two scratch Penpot files are deleted; live sources are retained. The owned temporary checkout is removed after push.

Time logged once on #551: **2h30m**, development 90m + estimated human review 60m + go-live 0m (timelog 1626). Development: inventory/planner 30m, native assets/relinking 25m, retained verification 20m, documentation/code review 15m. Development is conservatively capped; scope-correction work, its extra verification, discarded/failed authoring experiments and idle waits are excluded.
