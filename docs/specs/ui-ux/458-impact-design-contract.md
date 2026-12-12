# Impact redraw contract (#458)

| Field | Value |
| --- | --- |
| Ticket | [#458](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/458) |
| Status | Native redraw verified at revision 3089; Ready for design/documentation review |
| Code baseline | `release/2.0.0`, `fdbda9e6a7485fe6d844d0f07e654722fdf59fd2` |
| Design source | [1694.io 2.0, page 16](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8); initial revision 2700 |

- Source: #458, #333, #336, #337 and #453, all available comments, approved Impact handoff/prototype/validation, spec 07 sections 6, 16.4, 18 and 21.
- Target: `release/2.0.0`. Design and evidence only. Application and library masters unchanged.
- Started: 2026-11-30T18:09:17Z. Live metadata read: revision 2700; bounded native page read: 84,973 objects, 44 Impact boards. The whole-file read timed out; `get-project-files` and `get-page` succeeded.
- Preserve all existing board and descendant IDs, component references and interaction destinations. Fence writes against concurrent edits. Add missing cases rather than replaying an old generator base.

## Requirements

| ID | Contract |
| --- | --- |
| R1 | Live revision, ID/reference/interaction preservation, changed inventory and write/read receipts. |
| R2 | Full-width filter/count row, aligned first cards; type rows stack below 600px card width, including 1024px viewport. |
| R3 | Loading retains introduction and sidebar titles, busy placeholders, unchanged source information, no count/figure. |
| R4 | Vote period and rationale link; votes versus distinct actions count. |
| R5 | Automatic counted labels without DRep/date/rationale, current option first, earlier DRep votes retained, Always no confidence cases. |
| R6 | Totals unavailable, unknown delegation, unconfirmed period, unknown DRep, past-end page. |
| R7 | Source labels/periods, info bubble below title row, draft-language status. |
| R8 | Native renders, rendered critique, text-fit/contrast, prototype copy comparison and explicit omissions. |

## Boundaries

The approved standalone prototype uses synthetic data. #333 owns application implementation, #336 native-language approval, #337 production evidence. Project README, AGENTS, CLAUDE, applicable specs and CI were read; referenced `.claude/docs` constitution/spec paths are absent. No existing application symbol is changed. Manual `app-preview` and `production` jobs stay untouched. Remote CI is not checked or watched. No issue auto-closing relation will be inferred from a textual reference.

## Authoring and checks

The one-off projection/writer and explicit native source snapshots are retained in the [authoring checkpoint](https://qm.2lovelaces.io/files?file=cc9b85c9c8a344c58b6253529aee6626), not installed as application tooling. The repository retains read-only acceptance checks, tests, inventory and the byte-identical approved prototype. This keeps credentialed authoring separate from routine repository checks. Impeccable was not available. No application package or CI configuration is changed.

The first complete write was read back at 2811; fixture refinements at 2847. Native renders found 17 text-fit failures, corrected at 2938. The next layout pass was normalized to the reserved page origins and read back at 3015. Rendered critique then found mobile page-past-end notice/treasury overlap and inactive recovery-state pagination/blank gaps. A 24-board correction was written and read back at **3039**. Final rendered critique also exposed flattened pager siblings on phone and 768 dark variants; 12 follow-up board corrections were written and read back at **3051**. Final rendered critique then removes the space reserved for already-hidden footers and removed sidebar/filter bands; final spacing read-back and 24 recovery-state renders are **3075**. Three source-card clearance corrections follow at 3078. Final requirement re-read found seven 704px-wide type cards retaining phone-stacked rows across both themes. Reusing the valid native ready-table geometry preserves target IDs, references, fills and strokes, restores the 600px card-width contract, and is verified by a failing-first regression plus a fresh render of all 110 boards at read-back **3085**. A final rendered spot-check found mobile period headings crossing the source timestamp; clearance was corrected and read back at **3089**, with all six period examples rerendered and the other 104 source subtrees proved exactly unchanged. See spec 07 section 21.5 and the evidence index for every check, retained screenshot set and omission. Original 44 boards, descendant IDs, component references and interaction destinations remain present. Unrelated original objects are unchanged.

## Verification and limits

- 57 unit tests pass (38 existing plus 19 Impact tests), including four new native-layout regressions demonstrated failing before the checker fix. Ruff check/format, compileall and diff whitespace checks pass. Tests are serial because this unittest suite has no supported worker option and completes in under a second; native browser concurrency is three.
- 110 boards pass native read-back identity/copy/geometry checks against original revision 2700. All 110 were freshly rendered at 3085. A final mobile period-notice/source timestamp correction was read back at 3089; all six period examples were rerendered, and exact full-object subtree equality retains the other 104 results at 3085. The final set checks 15,798 visible text blocks with zero fit/page errors.
- The retained exact prototype SHA256 is `46fdff4fa1a398f0b741ff7cfee6470be24954244f4f182dd89d64444ffa1e3d`: 19 fixtures, 152 layouts and 13 journeys pass. The linked historical validation uses SHA `477cd12597e2ed38cbc7608bddcc7a2c03ba962a7681ecad288d43d2ea3d0c1e`; its 200-layout/20-check claims do not validate this retained copy.
- Native families: 16 English states at 1280/768/375 in both themes, 11 retained draft-language examples, a 1536 light example and 1024 light/dark. The prototype-only filtered-by-DRep, automatic-only, refresh-failed and dense/shared-action variants remain undrawn as separate native boards. Shared-action counting is shown in native ready copy. Explanation-open is a native family rather than its own prototype fixture.
- Native fixtures retain original action titles/IDs, dates/epochs, aggregate/tally values and GovTool + AdaStat link/source wording. The prototype uses different synthetic records/figures and “Read the full action”/GovTool-only wording. Native source rows retain their original order with Delegation periods appended; the prototype places Delegation periods second. Approved English control, period, recovery and state copy agrees. Native rationale targets the retained Votes board, not the application deep-action route (#452/#333). Native click journeys were not executed; behavior evidence belongs to the standalone prototype.
- Contrast is a structural sRGB text-box/fill audit, not raster WCAG conformance. Native glyph checking samples loaded Source Sans 3 through Chromium/CDP, not exhaustive CJK glyph acceptance. No React/API/live-wallet, screen-reader/zoom, Safari/Firefox, six-language approval or production parity claim.
- Native MR relationship is RELATED and non-closing. No Status widget is available, so labels/assignee/milestone/comments remain unchanged. No application/manual CI/deployment/environment/migration changes or go-live steps. Remote CI is not checked.

## Authoring recovery method

Before using a stored projection, compare board origins with the live baseline and normalize each projected subtree to its reserved live-board origin. Fence every live board against an explicit baseline or desired signature, write only pending boards at existing layer positions and verify the full final inventory. Treat grouped and flattened pager representations as one control group; exclude hidden overlapping legacy boxes when measuring visible content, source and footer bounds. Reuse canonical native table geometry while preserving target colour/reference identities when correcting a breakpoint. Rerender every affected card, or the full inventory, after visual corrections. One-off authoring sources remain outside application tooling in durable archives.

The [coordinate recovery audit](evidence/458/coordinate-recovery-audit.json) discloses 32 temporary unnormalized writes, the revision-fenced restoration, and which restoration journal rows are retained versus reconstructed. Reserved source origins are restored before final renders; failed recovery overhead is excluded from continuation billing.
