# #353 — wide Notes layouts

Started 2026-12-02T11:00:56Z. Target `release/2.0.0`.

## Requirements and locked layout contract

- R1: At `breakpoint.wide`, profile Notes uses one date-ordered list, two equal columns, 24px row/column gaps, equal-height cards per row and bottom-aligned card footers. Odd final cards retain their own height.
- R2: The 1440px shell contains a 1092px list, a 48px list/sidebar gap and a 300px sticky aside. List controls stay outside the card grid. Below wide, retain the existing column layout.
- R3: Six initial placeholders and whole-row continuation placeholders at wide; retained cards do not move. Empty/error panels remain at most 720px. Keep three-line titles/excerpts.
- R4: Note source order is article, audience/manage, conversation. At wide use 720px/560px columns, aligned to opposite shell margins, with conversation after audience/manage on the right. No independent scrollers. Private note gets its existing no-responses sentence; unreadable/loading states stay narrow. Banners at most720px.
- R5: Write/Edit uses one editable text input and the existing UserMarkdown sanitizer in both tab and live-pane preview. Wide removes tabs, shows labelled 560px non-live/read-only preview with exact empty sentence and existing caption, then Before publish/save; form remains720px. Locked submission freezes both panes. Access-denied states have no preview.
- R6: Note dialogs cap at520px only at wide; preserve narrow sizing and safe focus behavior. Verify available dialogs; do not rebuild missing #352 deletion behavior.
- R7: Retained unit and browser tests cover boundary1535/1536, larger desktop,1280/768/375, light/dark, keyboard/source order, malicious Markdown, resizing, loading/paging, odd/unequal cards and no page overflow.

## Sources and decisions

Ticket353 and every comment; linked242/255/345/346/348/351/354/355 and design follow-up411. Earlier MRs769/770 are merged and explicitly defer wide layout here. Root AGENTS/CLAUDE, README/CONTRIBUTING, frontend ui-sdk beta10 skill/index, release2 stack decisions, UI/UX03§2.4,08§5.4/5.5/12.1, existing implementation docs/tests/CI. No `.claude` constitution/spec or `.spec` exists in fresh checkout or its task-local parent. Current tracked specs apply. Shared unrelated workspaces were not read or modified.

Defaults after question window: branch `feat/353-wide-notes`; no backend/permissions/publish-contract change; translations/community acceptance354 and live-wallet acceptance355 excluded. 48px outer gap is necessary to satisfy the ticket's exact geometry (1092+48+300=1440); card gaps remain24px. Correct the existing mobile source-order discrepancy in favor of the explicit source-order requirement, preserving desktop narrow columns.

Penpot master was read via authenticated API at revision3089. Design-source render parity is not established by that read. GitNexus query/impact cannot resolve new Notes symbols (UNKNOWN); direct imports and tests are the fallback impact inventory, not a clean graph result. NoteList has ProfileNotesTab consumer; NoteListCard also serves global Notes; NoteReading serves standalone detail and dev fixture; NoteComposer serves new/edit forms. No API contract changes.

Manual CI jobs: app-preview, production, weblate_screenshots(manual/allow_failure). None authorized. Remote CI not checked.

## Verification and bounded scope

The wide browser suite lives in `cypress/dev/notesWide.cy.ts`, run by `pnpm test:wide-notes-browser`. The suggested `e2e/Notes/wide.cy.ts` would be automatically included in production CI although its `.dev.tsx` fixture is deliberately production-excluded; the dev inventory avoids that false production dependency. It exercises real components, session restoration, IndexedDB drafts and intercepted synthetic APIs, not real wallets or Preview services.

At1536px the design geometry is534px cards when the content viewport is1536px. A traditional8px browser scrollbar leaves1528px of usable viewport and yields530px cards. Assertions derive usable width and still require48px shell margins,48px aside gap,24px card gaps and300px sidebar; no overflow or hard-coded wider shell is introduced. Dialog centering is relative to the scroll-locked body, preserving ui-sdk scrollbar compensation.

Original implementation blocker, now superseded: the source branch did not yet contain #352's delete-note UI. At that handoff its delete confirmation/failure flow and deleted-list banner were not browser-tested. Do not invent that separate behavior. Existing composer link, widen, response removal, note-leave and note-rationale dialogs receive scoped520px caps at wide; unrelated shared dialogs retain their sizing. Available link dialog geometry/focus is browser-tested; shared dialog behavior retains its existing unit coverage. The review below integrates the merged dependency and verifies native wide deletion acceptance before changing readiness.

GitNexus detect_changes returned no changes because its configured index is not this task-local checkout; that is not accepted as scope evidence. `git diff --name-status` and direct import review are authoritative for this run.

Inline adversarial review found and corrected two testable issues: JS originally consumed1536px directly while Tailwind emits96rem (now read the emitted CSS variable so browser text preferences cannot split the modes); production Edit fixture interacted before IndexedDB restoration settled (now wait for `data-draft-ready` and enabled fields). Browser captures now request a2560px host window so1536/1920 layouts are not clipped; sticky-aside evidence uses viewport capture instead of a misleading stitched full-page repeat.

Rendered critique inspected complete Write/light, Edit/dark, Note/dark and cards/dark output: the720/560 measures, alignment, wrapping, three-line truncation, bottom-aligned row footers and theme continuity match the written layout. No pixel-for-pixel Penpot comparison, independent design approval, native screen-reader or live-wallet claim. The first sticky full-page capture repeated the aside during stitching; viewport captures replace it.

Production rerun isolated a second, separate fixture fault: the conflict test intentionally retained "My unsent changes" in IndexedDB and the following first-publication test reused the same wallet/note. The Edit fixture now explicitly deletes its own synthetic draft database and gates session restoration on completion; ordinary device-draft recovery tests remain untouched. The note-launched rationale's subsequent review dialog also opts into the same wide cap; unrelated vote-dialog entry points do not.

A parallel stress run (six unit workers plus a dev browser, with production verification on a separate checkout) exposed two asynchronous unit-fixture faults and one slow dev-auth mount. Retain the stress result rather than treating it as success. The note-reader test now asks specifically whether its own loading copy appeared, rather than assuming reactions/responses have no independent status. The account-draft fixture explicitly flushes the first asynchronous change before checking saved; its exact persisted-value/isolation assertions remain. Final browser and full-unit acceptance runs are separated to avoid resource contention; no retries, skipped tests or weakened assertions.

## Original implementation acceptance

- `pnpm exec vitest run --maxWorkers=6`:2868/2868 tests,300/300 files, exit0 on Node26.14.0. Full runs separated from dev-browser load after investigating the stress failures.
- `pnpm test:wide-notes-browser`:8/8 journeys, exit0; both themes;1535/1536 boundary,1920/1280/768/375; exact column/gap/measure, source/Tab order, loading/paging, safe preview, resize, link-dialog geometry/focus and editor axe. Final captures include separate sticky/top viewport images, not stitched aside repeats.
- `pnpm test:note-composer-browser`:production build exit0 on pinned Node26.13.1 and22/22 publish/edit/device-draft journeys exit0 on14c42a83. Final changes after that head are unit-fixture/documentation only.
- App/Cypress types, full frontend formatting and lint pass (0errors;81 existing warnings, none in changed files). Backend/queue code unchanged; their suites were not rerun.
- Inline /lido-pr and OCR1.13.13 rules applied to the entire diff, default-path-excluded tests included. No remaining change-level finding. GitNexus is unavailable for this checkout, not a clean graph result.
- At the original implementation handoff, MR779 remained Draft for missing #352 deletion UI/acceptance; #353 status was unchanged. Read-back confirmed issue353's related-MR set includes779 and its closing-issue set is empty. Native Development/branch association remains unverified.
- Remote CI not checked; no manual job, merge or deployment. No follow-up scheduled. Clean up this run's scratch and verification checkouts and watches after durable handoff; preserve unrelated shared state.


## Review integration, 2 December 2026

The target now includes [!776](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/776), merged at 12:31 UTC, for #352. The review merges `release/2.0.0` at `46ce5d92e` into this feature branch without rewriting its history. Both list conflicts retain the wide placeholders and the deletion callbacks, immediate count updates, fallback focus and regression tests.

The shared delete confirmation/failure dialog opts into the 520px wide cap, retaining its 480px narrow maximum. The deletion banner is capped at 720px at wide. A unit regression first failed on the missing dialog class before the fix. Production deletion acceptance now includes 1536px and 1920px in both themes, centered dialog geometry, a narrow deleted-list banner and wide failure/retry behavior. No permission, request or deletion semantics change.

The wide-list browser test now asserts descending card IDs, traverses every card link with Tab, and checks eleven cards with the final card in the left column. Preview and development-fixture branches no longer use nested ternaries, following the repository review rules. Existing wide/narrow preview and publish/edit/draft tests guard behavior.

GitNexus impact queries cannot resolve these recent Notes symbols (UNKNOWN). Direct callers are NewNoteForm and UpdateNoteForm for NoteComposer, ProfileNotesTab for NoteList/NoteDeletedBanner, and NoteOwnerActions plus NoteComposer for DeleteNote. The dev fixture is production-excluded. Git diff and the complete 34-path coverage checklist are authoritative for this review; unrelated changes already on the merged target are not part of this MR diff. Final check results and readiness are recorded in the review report and MR note. No new deployment step, environment variable or migration is introduced by these fixes.


The review also corrects the shared dev-browser readiness probe: one route request may use the remaining 120-second startup budget, instead of being aborted every five seconds while cold compilation is still running. The total startup deadline, browser assertion timeouts, retries and acceptance assertions are unchanged. Initial startup failures are retained in the report. Test-only fixture corrections account for the scroll-locked body width and the ten-note API page limit; they are not application changes and their troubleshooting time is excluded from billing.

Review acceptance: full Vitest 2907/2907 tests in 303 files (two workers); app and Cypress typechecks pass; full ESLint passes with 0 errors and 81 existing warnings; full frontend formatting passes. Wide browser acceptance passes 8/8. Production deletion build and 13/13 journeys pass, and the final production composer build plus 22/22 publish/edit/device-draft journeys pass. Both production harnesses use Node 26.13.1 and synthetic local fixtures. The earlier parallel source-scan timeout, startup failures and corrected test-fixture assumptions remain in the review evidence; no tests were skipped, retried automatically or weakened. Remote CI is not checked. The merged dependency and this acceptance remove the original Draft blocker; the review settles MR readiness and issue status after pushing. No merge or deployment is performed.
