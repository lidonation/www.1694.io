# 08 — Notes, responses and publishing

Design specification for [#242](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/242). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Status | Design approval and recorded open checks remain pending; #407 global-list API contract, #408 first-page global reader and #409 reader lifecycle implemented for release review on 2 December 2026; #410 release validation is blocked and the footer remains off |
| Review baseline | Documentation review: 22 November 2026. Design-pass evidence checked against the revision-1736 read-back; existing application-code baselines below remain historical and were not revalidated by this docs-only pass. Design approval and the open checks remain pending. |
| Target | Branch from and merge into **`release/2.0.0`** |
| API amendment baseline | #407: `release/2.0.0` at `577ebf7a6f637b290c6143494f4ca19b9f379b24`, read on 2 December 2026. Data-contract implementation requested by Darlington; numbered-page restoration is the disclosed implementation default, not new design approval |
| Global reader amendment baseline | #408: `release/2.0.0` at `219640f427b89f3d214b218ffa74ec90fb133b4c`, read on 2 December 2026. Darlington requested implementation of #408; its 24 November baseline selection authorizes this slice, not design approval |
| Reader lifecycle amendment baseline | #409: `release/2.0.0` at `46ce5d92`, refreshed on 2 December 2026. Requested by Darlington; implementation and tests do not confer design or linguistic approval |
| Release-readiness code baseline | #410: refreshed `release/2.0.0` at `46ce5d92ed066c06ae09cf406ddef7db81a83b77` on 2 December 2026; exact tested feature revision and bounded results are in [the release record](evidence/410-global-notes-release.json). This is not design or linguistic approval |
| Code baseline (historical) | `release/2.0.0` at `5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87`, read on 19 November 2026. Code links below are pinned to that commit |
| Dependencies | [01 — brief](01-redesign-brief.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet, ownership and preferences](04-wallet-and-ownership.md), [06 — profiles](06-profiles-and-metadata.md), [07 — activity and governance](07-activity-and-governance.md) |
| Decisions | Darlington reviewed the boards and this document on 19 November 2026 and merged it ([!535](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/535)). He then answered three questions, and section 13 records the result: landing on the note after publishing and the deferral of moderation are **decided**; the Notes tab loads **ten notes a page** and shows them in **two columns on large desktop**; **an only-you note can be the source of a rationale**. He then settled the last open point of that review: **responses support Markdown** ("Yes, markdown in responses"; section 6.3). The same day he **confirmed the large-desktop width of 1536 px and extended it to every page** ("1536px is godd"; "Yes, every page should get 1536"; sections 5.4, 12.1 and 13.1, and spec 03, section 2.4). Seven defaults he was shown and did not speak to stand as merged. One earlier instruction is his: the visibility faults found in the source "should be fixed with the new tickets", so section 2.1 states them as build requirements. Later that day he asked for the side column of the Notes tab to change: **About notes closed by default, the column kept in view while the list scrolls, and three or four figures about the notes with charts under it** (section 5.5; section 13.1, item 14). On 21 November 2026 he confirmed the seven standing defaults ("The defaults are good"; section 13.2), accepted the side-column figures as drawn for now ("This is fine for now"), and settled three points of the global Notes page and what happens to an old upload with no recorded note (section 13.4, items 37 to 42) |
| Design source | Penpot `1694.io 2.0`, read back at **revision 865** (the 1536 px boards of section 12.1 at **revision 880**), page `17 Notes`, with five boards on `15 Profiles`, five on `12 Prototype` and the rationale dialogs on `16 Activity and governance`; references and evidence in section 16. The side column of section 5.5 was written at **revision 951**, and its open state on page 12 at **revision 958**. The design pass [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367) of 21 November 2026 was written at **revision 1693**: Add an image and the rendered Markdown in the response box, the decided hint, "Save for only me", the longer draft status line and the note title at 28 px on phones (section 16, "The design pass of 21 November 2026") |

Paths are relative to the repository root. Requirements are proposed build behaviour unless explicitly identified as existing. Names, counts, dates and note text on the boards are illustrations, not data.

## 1. Scope and boundaries

A reader can open a DRep's notes, read one comfortably at any length, and see who else may read it. A signed-in reader can react and respond. The DRep who owns the profile can write, share, edit and delete a note, and always knows whether it has been published and to whom.

- **#242 (this document):** the Notes tab of a DRep profile, the page for one note, reactions and responses, the note editor (write and edit), who can read what, drafts and interrupted work, delete, and the seven dialogs these need.
- **#240:** the profile frame, header and tab row the Notes tab sits in (spec 06). This document fills the tab that spec 06 approved and changes nothing else there.
- **#241:** the note as a timeline entry and the dialogs that turn a note into a vote rationale (spec 07, section 9). This document supplies the note model, the owner's list and the visibility rules those rely on (section 10).
- **#238:** signing in, ownership states, session end and the permission matrix (spec 04, sections 6 to 8). Reused, not redrawn, except for the wording of the session-ended dialog when a note is being written.
- **Not in this ticket:** the design of the global Notes page at `/dreps/notes`. The brief (decision D5) left that feed unlinked and unchanged; on 21 November 2026 Darlington decided it is a linked and designed page (section 3.1), and its design is owed under [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392). Also not here: direct messages, recommendation feed, following or project updates; DRep-written text is not translated.
- **Deferred, confirmed by Darlington on 19 November 2026** (section 13, item 7): the DRep removing someone else's response, reporting a note or a response, and any moderation queue. The ticket asks for "the existing moderation/correction route … confirmed in the audit": the inspected source has none (section 2.1, S10), so none is drawn as if it existed.
- No application code, API or migration is changed by this ticket, and no build tickets are filed with it.

## 2. Current implementation: facts and gaps

Read in the source at the pinned commit. Nothing in this section was reproduced against a running service.

| Area | What the inspected source does | Design implication |
| --- | --- | --- |
| Where notes are read | As entries on the timeline ([`DrepTimelineDesktop.tsx`][f-tld], [`DrepTimelineMobile.tsx`][f-tlm]) and in the unlinked feed `/dreps/notes` ([`NotesPage.tsx`][f-np]), which loads 20 at a time in both scroll directions. Both render the whole note with its responses inline through [`SingleNote.tsx`][f-sn] | There is no page for one note and no Notes tab. Both are **new routes** (section 3). The feed becomes the global Notes page (section 3.1; decided 21 November 2026) |
| Reactions | Four kinds: like, thumbs up, thumbs down, rocket ([`reactions.ts`][f-rx], [`SingleNote.tsx` L204–216][f-sn-icons]); a signed-out reader who reacts is shown the sign-in modal | Keep the four, in that order. Each is a toggle button with its count |
| Responses | [`Comment.tsx`][f-cm] nests replies with no depth limit, 20 px further in at each level; a response is written in the Markdown editor, shown through the same renderer as a note (S13). [`postRemoveComment.ts`][f-prc] exists with the comment "may come in handy later" and no caller | Replies are drawn one level deep. A reader removing their own response is **new in the interface**. Responses keep Markdown, the same set of elements as a note's text since 20 November 2026, behind a sanitiser (section 6.3) |
| Writing | [`NewNoteForm.tsx`][f-nnf] and [`NewNotePostForm.tsx`][f-nnpf]: title (3 to 255 characters), tags, Markdown text (at least 10 characters) with Write and Preview, visibility. On success it shows a toast and goes to `/dreps/workflow/notes/{id}/update` | Keep the fields and limits. After publishing the owner lands on the note, not on the edit form (section 13, item 4) |
| Visibility choice | [`PostVisiblityInput.tsx`][f-pvi] offers `everyone`, `delegators`, `myself` | Keep the three values. Each choice says in a sentence who can read the note |
| Files and links | The editor toolbar uploads PNG, PDF, WebP and JPEG through `POST /attachments/add`, states a 10 MB limit, and inserts Markdown; a link is inserted as Markdown ([`MultipartDataForm.tsx`][f-mdf]). The script's list of types and the file picker's differ (S11) | Attachments and links are listed under the text as their own rows. One list of types, enforced on the server: PNG, JPG, GIF, WebP, PDF; no SVG |
| Editing | [`UpdateNoteForm.tsx`][f-unf] posts the same fields to `POST /notes/:id/update`; the [update page][f-up] opens the sign-in modal when no wallet is connected and loads the note through `GET /notes/:id/single` | Edit says what is already published and to whom. Widening who can read a note is confirmed first |
| Unsaved work | Nothing warns before a note in progress is lost (spec 04, section 11, item 5) and nothing is kept on the device | Leave confirmation and a local draft (section 8) |
| Slow publish | One spinner in the submit area; issue #111 recorded that creating a note felt stalled | Publishing is its own state with words, and a failure keeps everything typed |
| Notifications | [`note.service.ts` L91–96][b-ns-reg] notifies the DRep's delegators when a note is created with any visibility except `myself`. Updating a note notifies nobody | The form says so before publishing. A note first shared after being "Only me" must notify once (section 7.4) |
| Delete | No route, service method or control removes a note | **New capability** (section 9) |
| Moderation | No report, flag, hide or review route exists for notes or responses | Out of scope and stated as such (section 13, item 7) |

Other reusable source: [`MarkdownEditor.tsx`][f-me], [`TextEditOptions.tsx`][f-teo], [`SingleNoteResponses.tsx`][f-snr], [`useGetNotesQuery.ts`][f-ugn], [`getDRepTimeline.ts`][f-gdt], [`note.entity.ts`][b-ne], [`comments.service.ts`][b-cs].

### 2.1 Source findings that become build requirements

Each finding was re-read in the code on 19 November 2026. None was exercised against a running service, so each is "the code as written does this", not "this was exploited". Darlington's instruction is that they are fixed by the build tickets for this spec; the right-hand column is therefore a requirement, not a suggestion.

| # | Finding in the source | Requirement for the build |
| --- | --- | --- |
| S1 | **Who the reader is, on the notes feed and on the DRep timeline.** Detail in #338 (not public) | The reader's identity comes **only from the authenticated session**. A stake key in a query string or body is never used to decide visibility. Signed out means the "everyone" set and nothing else |
| S2 | **Paging the notes feed.** Detail in #338 (not public) | Visibility is one condition that every page of every list passes through, combined with the cursor by AND. Covered by a test that pages past a restricted note |
| S3 | **Reading one note by id.** Detail in #338 (not public) | The single-note read applies the matrix of section 4 and answers as section 6.4 describes. The same check guards a note's responses, reactions and attachments |
| S4 | **Who can change a note.** Detail in #340 (not public) | Update and delete require the session to own the DRep profile the note belongs to, checked on the server at the time of the request. Only the editable fields are accepted |
| S5 | **Who a note is created for.** Detail in #340 (not public) | The DRep and the author are derived from the session. The author is stored |
| S6 | **Adding, removing and reading responses.** Detail in #342 (not public) | Adding needs a session and the right to read the note; the author is the session's. Removing is by response id and only by its author (section 13, item 7). Reading follows the note's visibility |
| S7 | **Who a reaction is recorded for.** Detail in #342 (not public) | The reacting identity is the session's, and the reader must be allowed to read the note |
| S8 | **No delete.** No controller in `backend/src` exposes a route that removes a note | A delete route, owner only, as section 9 |
| S9 | **Titles are unique across the whole site.** `title` is a unique column ([`note.entity.ts` L9–10][b-ne-title]); a duplicate is answered with 409 "Duplicate Note found" ([`note.service.ts` L100–106][b-ns-409]). Two DReps cannot both publish "Why I voted yes" | Unique per DRep, not globally (section 13, item 8). Needs a migration |
| S10 | **No moderation route.** No endpoint or screen reports, hides or reviews a note or a response | Not built by this work. The spec does not draw one (section 13, item 7) |
| S11 | **Uploading and serving attachments.** Detail in #343 (not public) | Uploading needs a session: the owner's for a note's attachments, and for an image in a response the session of a reader who may read the note (section 6.3, rule 13). A file attached to a restricted note is served only to a reader who may read that note. Type and size are checked on the server, the type from the file's content |
| S12 | **The tag field has two names.** The DTO declares `note_tag` ([`createNoteDto.ts`][b-dto]); the forms send `tag`, which is the entity's column name. **Validating a request on the server.** Detail in #340 (not public) | One name. Title length, text length, visibility value and tag shape are validated on the server as well as in the form |
| S13 | **How note and response text reaches the page, and the length of a response.** Detail in #344 and, for the server, #342 (not public) | Note and response text is rendered through one allow-list renderer and sanitiser; raw HTML is never rendered; a response gets no embedded content, an image only when it is a 1694.io upload (section 6.3, rule 5) and a technical length ceiling, all enforced on the server as well (section 6.3, "Formatting in a response"; section 14, item 12) |

For S1 to S7, S11, S13 and the validation part of S12 this section states the area and the requirement only. The detail of those findings is kept in the tickets named in each row, which are not public, and is restored here once the fixes are released. Earlier revisions of this file and of the related merge requests, which carried that detail, remain in the repository's history and in merge request history: history is not rewritten (decided 21 November 2026; section 13.5). The remedy is the fix: the hotfixes #393 to #397 on the live site, and #338, #340, #342, #343 and #344 for 2.0. S8, S9, S10 and the naming part of S12 are missing features or naming and are stated in full. When each finding is fixed was decided on 21 November 2026 (section 13.3).

## 3. Route mapping and navigation

Routes are shown without their locale prefix. The locale and the site's network are preserved in every internal link. Segment names follow the repository (`[drepid]`, `[noteid]`).

| Route | Use | Status |
| --- | --- | --- |
| `/dreps/[drepid]/notes` | Notes tab of a DRep profile | **New.** Named by spec 06, section 3 |
| `/dreps/[drepid]/notes/[noteid]` | One note, with its responses | **New** (section 13, item 9) |
| `/dreps/workflow/notes/new` | Write a note | Kept |
| `/dreps/workflow/notes/[noteid]/update` | Edit a note | Kept |
| `/dreps/[drepid]/timeline?category=n` | Notes among the DRep's activity (spec 07) | Kept. "Read note" on an entry opens the note's page |
| `/dreps/notes` | The global Notes page: notes from all DReps | **Route kept; the page is redesigned and linked from the footer only** (decided 21 November 2026; section 3.1). Design owed: [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) |

- Profile tabs stay **Profile · Timeline · Votes · Delegators · Notes** (spec 06). Notes is a link with `aria-current`; below 768 px it is an entry of the "Section" select.
- The note's page shows breadcrumbs from 768 px (Home › DReps › the DRep › Notes › the title, shortened) and a single **All notes** back link below that width. Back in the browser returns to the list at the position it was left, with the notes already loaded still loaded.
- **Paging is in the URL**, as on the Votes tab and the directory: `?page=n` means the first *n* pages of ten are loaded, so reload, Back and a shared link restore the same list. Without the parameter the tab opens the newest ten. **Show older notes** raises it by one without adding a history entry for each load. A value beyond the last page shows everything there is.
- The owner's filter on the Notes tab (section 5.3) is in the URL so that a filtered list survives reload and Back. The parameter name is for the build to settle.
- A note's address never contains its title. It is the same address for every reader; what it shows depends on who is reading (section 6.4).
- The editor routes are reached only from **Write a note** and **Edit**. Opening one directly without the right to use it shows the states of section 7.6, never an empty form that fails on submit.
- Dialogs (add a link, leave, delete, share with everyone, remove a response, session ended) are dialogs over the page they were opened from, not routes.

### 3.1 The global Notes page (`/dreps/notes`)

**Decided by Darlington, 21 November 2026:** "the profile restricts notes to that drep, where the global notes routes show all notes from all drep, following their visibility rules. Public always show, plus what the logged in user can see." and "linked and design page, link goes in the footer only". This replaces "kept, unlinked, not redesigned" for this route, and decision D5 of the brief as far as it concerns it.

1. **Two lists, two scopes.** The Notes tab of a DRep profile (section 5) lists only that DRep's notes. The global Notes page lists notes from all DReps.
2. **One visibility rule.** Both follow section 4, note by note: a note shared with everyone is always listed; a signed-in reader also sees what that reader may see, which is the delegators-only notes of the DRep their wallet delegates to and, for the owner of a profile, their own delegators-only and only-you notes. Not listed means not counted (section 4, rule 2).
3. **Linked from the footer only.** One link, labelled "Notes", in the Explore column of the footer (spec 03, section 4.2). No header item, header menu or mobile-menu entry links to the page. The label "Notes" and the Explore column were this document's proposal and are accepted: decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 13.5, row 3).
4. **The route is the existing `/dreps/notes`.** Nothing in this section's route rules requires another: the segment names follow the repository, the route exists today, and a static `notes` segment does not collide with `/dreps/[drepid]`, as `/dreps/list` and `/dreps/workflow` already show. Addresses already shared keep working.
5. **Designed; approval is owed.** The boards are in the Penpot file `1694.io — 17 Global Notes (optimized)` (design pass of 5 December 2026, below), drawn from the 24 November draft and revised after a rendered critique, a structural check and a walk of every prototype link in Penpot's own viewer. The design is not approved until Darlington approves it. [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) designs it, reusing the note card and list of section 5. The first-page build (#408, #409) went ahead on the 24 November baseline at Darlington's request; the page is not linked from the footer before #410's release gate.
6. **The sentence about what is not shown** (decided by Darlington, 21 November 2026; asked whether it is the same as the profile tab's for signed-out readers, and whether signed-in readers see "the DReps you delegate to": "Correct"). Signed out, the page shows the Notes tab's sentence unchanged (section 5.1, item 5): "Some notes may be shared with delegators only. Sign in to see the ones shared with you." with **Sign in**. It stays general, so it reveals nothing about any one DRep. Signed in, the sentence speaks of "the DReps you delegate to" where the tab's two signed-in sentences speak of "this DRep": "Notes shared with delegators only are shown and counted here only for the DReps you delegate to. They are marked." One sentence serves every signed-in reader, whether or not their wallet delegates. What he decided is the signed-out sentence and the phrase "the DReps you delegate to"; the rest of the signed-in sentence is this document's wording and is accepted as written here (decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"); section 13.5, row 1), and the boards of [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) carry it.
7. **No "Notes in numbers".** The figures of section 5.5 are about one DRep's notes and are not carried over to this page (decided by Darlington, 21 November 2026; asked whether "Notes in numbers" is not carried over: "yes"). The page shows no figures about notes and asks the API for none.
8. **No owner controls on these cards.** Edit, Use as vote rationale and Delete are not on a card of this page, for any reader, the note's owner included; they stay on the owner's own Notes tab (section 5.3) and on the note's page (section 6.5) (decided by Darlington, 21 November 2026; asked whether owner controls are left off these cards and stay on the owner's tab and the note's page: "Yes").
9. **Paging, as on the Notes tab.** The page loads the newest ten notes and ten more with each Show older notes, and `?page=n` restores the list, by the rule of section 3. It has no `?note=` parameter: a note opens at its own address, `/dreps/[drepid]/notes/[noteid]`. Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own") (section 13.5, row 2).

#### Design pass, 5 December 2026 (#392)

**Status: drawn, critiqued, revised and checked; waiting for Darlington's approval.** The boards now live in their own Penpot file, [`1694.io — 17 Global Notes (optimized)`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=a8717060-910c-81f7-8009-0d253c34c12e&page-id=af5349d1-22ba-5460-9974-89229a7fad06), linked to `1694.io — Shared design library (optimized clean)` and following the convention that new design pages go in per-page optimized files because the main file is too heavy to open. It has two pages: `17 Global Notes` (108 boards in a grid: one row per state, one column per width and theme, the languages below) and `12 Prototype · Global Notes` (the 26 prototype boards of the 24 November draft plus Home, Write a note, Sign in and Entities so the journeys start and end on real screens). Board ids are the ids of the 24 November boards in `1694.io 2.0`, so links and earlier evidence still resolve. Revision 73.

What this pass found in the 24 November draft and fixed (from renders through Penpot's own renderer and the check below):

| # | Finding | Severity | Fix |
| --- | --- | --- | --- |
| 1 | Owner actions on cards. At 768 and 1536 px the delegator and owner boards showed **Edit**, **Use as vote rationale** and **Delete** on delegators-only cards, against rule 8. The check found it on 16 boards | Critical | Hidden on every card, with their underlines |
| 2 | Three loose link underlines under the Only you card on every owner board, left from hidden owner actions | Major | Hidden |
| 3 | **Write a note** was plain text between the lead and the reader sentence, not the button the Notes tab uses | Major | The tab's primary Button, after the reader sentence and above the count: its own width from 768 px, full width at 375 px (rule 12) |
| 4 | Home's footer **Notes** had no link in the prototype, so the footer journey could not start from Home (the Home prototype board was redrawn after the 24 November pass) | Major | Linked to `Global Notes: signed out — 1280 — light`, here and in `1694.io 2.0` page 12 |
| 5 | Text kept a cached layout whose font Penpot's renderer and viewer could not resolve, so renders and the viewer showed a serif fallback instead of Source Sans 3 | Major for review | Cached layout removed; Penpot lays the text out again |
| 6 | A DRep with no name was shown by its ID twice | Minor | **No name provided** in the secondary colour, the ID under it, the pair one link, as in directory rows and timeline entries (spec 03, section 5, item 5) |
| 7 | **Show older notes** was a bespoke 320 px box with the count below it | Minor | The tab's Button with the count beside it from 768 px and under it at 375 px; while loading, the tab's progress mark and "Loading older notes…" (rule 13) |
| 8 | At 375 px 24 cards kept a two-line box for a one-line title: 26 px of dead space | Minor | Box fitted, content below moved up |
| 9 | At 1536 px every row kept room for a two-line author name, also in rows where no name wraps: 27 px of dead space | Minor | Closed in rows where no name wraps; rows with a wrapping name keep their dates aligned |
| 10 | Author name boxes sized for three lines; a long name could run to three lines | Minor | A name wraps to two lines and is then cut with an ellipsis (spec 03); the ID line sits 4 px under the name |

The same check run on the 24 November boards in `1694.io 2.0` fails findings 1 to 4 and 6; on the revised file, read back at revision 73, it passes all 17 checks.

**What was run, and what was not:**

| Layer | Method | Result |
| --- | --- | --- |
| Structure and content | [`checks/global_notes_boards.py`](checks/global_notes_boards.py) on a read-back of the file: coverage, both reader sentences word for word, counts by reader, ten cards, restricted notes and badges by reader, no owner actions, no figures or filters, Write a note for the owner only and drawn with the shared Button, one `h1`, breadcrumbs from 768 px, no Notes in the header and Notes in the footer, newest first, equal rows at 1536 px, no ID shown twice, authored titles untranslated, every prototype link lands | **pass**, 17 of 17 |
| Visual | All 138 boards rendered by Penpot's own renderer at revision 73 (design fonts installed on the rendering computer), then looked at: the four widths in both themes, the reader states, the list endings, five languages | **pass**: 138 of 138 rendered, no renderer error, no text overflowing its box; findings 1 to 10 above came from the earlier renders |
| Prototype | Penpot's viewer, every distinct link on every board of page `12 Prototype · Global Notes` clicked and the board it lands on read back: Home's footer → the list, each list → its ten notes, its four authors and its loading-older board, every Back from a note, Write a note, Sign in | **pass**, 210 of 210 at revision 37; the 32 author links, whose hotspots grew at revision 73, clicked again there: 32 of 32 (two needed a second attempt because the viewer had not drawn the board yet). Nothing else on page 12 moved between the two revisions |
| Not run | Screen reader, keyboard-only and zoom; Safari and Firefox; native-speaker review of the five drafted languages; parity with the build (#410). No WCAG conformance is claimed | **not run** |

**Q's choices in this pass, for Darlington to confirm or overturn:**

1. **No name: "No name provided" and the ID**, as the ticket asks ("the DRep identity pattern already drawn for directory rows and timeline entries"). The alternative is the voter page's rule (section 15.5 of spec 06): the shortened ID in the place of the name and not repeated. The build (#408) does the second.
2. **Write a note after the reader sentence**, not between the lead and it, so the sentence stays under the lead as rule 13 says. This is also where the build puts it.
3. **DReps stays marked as the current header item** on this page, because the route is under `/dreps/` and the built header marks it so. The header still has no link to the page (rule 3). The alternative is no current item.
4. **The 24 November boards stay in `1694.io 2.0`** until Darlington says otherwise; the optimized file is the one to review and edit. Removing the 134 old boards from the main file (as was done for Pulse) is one write.

Rules 10 to 13 below are amended by this pass where marked.

#### Draft design handoff, 24 November 2026 (#392)

**Status: superseded by the design pass of 5 December 2026 above**, which moved these boards to their own file, fixed what is listed there and completed the prototype walk. Kept for its history: Penpot was inspected at revision 1765 and the draft changes finish at revision 1856. The native viewer successfully followed Home's footer Notes link to the global list, then stalled rendering the global list canvas; note, author, Back and paging clicks are therefore **blocked**, not passed. Do not begin the implementation-ticket handoff on the strength of board existence alone. Application code is untouched.

10. **Page frame.** One `h1`, Notes; Home › Notes from 768 px; no breadcrumb at 375 px. The lead is **“Notes written by DReps on 1694.io. They are not on chain.”** There is no profile frame, side column, About notes panel, Notes in numbers, search, filtering or sorting. The content is centred: one column up to 852 px at desktop sizes below 1536 px; at 1536 px, a 1092 px list comprising two 534 px cards and a 24 px gap. At smaller sizes use the shell gutters (16 px at 375, 32 px at 768). Shell width remains independent of the narrower reading column.
11. **Author and card reuse.** A global-only author wrapper precedes the existing card body. It shows a linked display name or DRep-ID fallback, the DRep identifier, and an optional ADA Handle beside, never instead of, the identifier. The author link targets `/dreps/[drepid]/notes`; the note title and Read note target `/dreps/[drepid]/notes/[noteid]`. A long name wraps in the stress/default fixtures; restricted-reader fixtures demonstrate a compact label whose full identity remains available on the profile. A handle is display-only and conditional on #363's unfinished resolution contract, not ownership or delegation evidence. The initial profile drawings were not linked note-card components. This draft promotes 51 existing width/theme/content specimens into linked library components and links their 31 originating profile boards without changing their intended appearance. Global cards reuse those bodies. The explicit extensions/overrides are the author wrapper, border ownership by that wrapper, fixture content, equal-row sizing, and suppression of Edit/Delete/Use as vote rationale. Prototype copies are not proof of production component reuse; verify rendered parity again before approval. **Amended 5 December 2026:** a DRep with no name reads **No name provided** in the secondary colour with the shortened DRep ID under it, the pair one link, as in directory rows and timeline entries; the ID is never shown twice. A name wraps to two lines and is then cut with an ellipsis; its full text is in the link's accessible name. The ID line sits 4 px under the name. **Edit**, **Use as vote rationale** and **Delete** are hidden on every card for every reader (rule 8); the 24 November boards still showed them at 768 and 1536 px.
12. **Owner action.** Only a signed-in owner of a claimed profile sees **Write a note**, above the list, following section 7.6. Other readers do not see it. The owner does not get Show chips or management actions on global cards. An Only you card retains the shared explanation that nobody else can respond, rather than reaction/response controls. **Amended 5 December 2026:** **Write a note** is the Notes tab's primary Button, placed after the reader sentence and above the count: its own width from 768 px, the column's full width at 375 px.
13. **Hierarchy and pagination.** The exact rule 6 reader sentence is under the lead, above the count/list. All populated draft boards draw ten cards with an accurate “Showing 10 of …” line, not a shortened illustration claiming ten. Dates are newest first in row-major reading order; two-column rows have equal outer heights and bottom-aligned actions. The three-line title/excerpt clamps, wrapping tags, restricted badges and optional metadata remain the shared card rules. No nested scroll box. Loading older notes keeps the current reader's cards and total; separate signed-in, delegator and owner loading boards avoid switching to the signed-out list. The runtime still appends the next ten on success, advances `?page=n`, hides the control at exhaustion, and restores the place on Back. These runtime behaviours are specified, not demonstrated by a working application or a completed prototype journey. **Amended 5 December 2026:** **Show older notes** is the Notes tab's Button, with the count beside it from 768 px and under it at 375 px. While older notes load, the button's place shows the tab's progress mark and "Loading older notes…", and the count stays. At 375 px a one-line title no longer keeps a two-line box; at 1536 px a row keeps room for a two-line author name only when one of its names wraps.

**Reader fixture.** The same synthetic set contains 20 public notes, two delegators-only notes by Ada Lovelace, and one Only you note owned by Ada. Totals are 20 signed out, 20 signed in without delegation, 22 for Ada's delegator, and 23 for Ada as owner. Restricted records are inserted by date, not appended after public records. The 1,284-total long-content board is a separate density fixture. No count implies unreadable content. DRep names, handles and authored titles/body text remain untranslated.

**States.** Loading shows skeletons without a fabricated total. None yet says **“No notes yet”** and **“There are no notes you can read yet. Come back later.”** Error says **“We could not load the notes”** with **Try again**. Empty/error panels are at most 720 px. Loading older notes preserves content and control position and prevents duplicate requests. Failures when loading more must keep the loaded list and offer retry; changed sessions/delegation must revalidate restricted data before redisplay. Loading/error recovery, semantic announcements, keyboard focus restoration and screen-reader order require execution checks during implementation. Do not infer production accessibility from these drawings.

**Accessibility and content rules.** One page h1; card-title levels match section 5 and authored Markdown headings are no higher than h4. Use links for author/note navigation and buttons for retry/load-more. Apply the shared focus, hover, disabled and contrast tokens, 44 px intended action targets, reduced motion and row-major focus order. Bring focus to the first appended card after successful loading. Long identifiers must wrap or use the shared truncation/full-value disclosure pattern rather than force page overflow. No native-viewer or static export test establishes WCAG conformance.

#### First-page implementation boundary (#408, 2 December 2026)

Darlington requested implementation of #408 against its selected 24 November baseline. This supersedes rule 5's old implementation hold **for this slice only**; the design, native-viewer and linguistic checks above remain unapproved and belong to #410. The global reader uses the existing shell and `NoteListCard` body. Its opt-in author header adds a linked name (canonical DRep ID when the name is absent) and the ID. Only the global variant stretches to its grid row and bottom-aligns its actions; profile cards keep their existing presentation. No handle or remote author image is required or fetched. The public canonical is `https://www.1694.io/{locale}/dreps/notes` (or the configured `SITE_ORIGIN`); metadata title/description and UI copy use the six catalogs. Query variants do not change this first-page canonical.

The dynamic route fetches only page 1 without credentials, forwarded cookies, authorization headers or shared caching. It renders public summaries, author links and publication dates into anonymous HTML. A malformed response, a restricted summary or viewer reaction in an anonymous response, an impossible count, or a missing canonical author ID fails the whole read: no partial list with a misleading total and no broken numeric-profile link. A missing display name falls back to the canonical ID. On failure the browser retries the same first page with the current session mode. No fabricated total is displayed while loading or after an error. Signed-in summaries are fetched only in the browser; no restricted content enters the server payload. The ownership hook's confirmed claimed-owner state gates Write a note, independently of wallet connection.

#408 replaced the old nested/bidirectional feed with the first ten summaries. #409 now implements the prefix lifecycle below. #410 still owns footer activation and final native-viewer, design-parity, assistive-technology and linguistic release acceptance. See the [first-page implementation record](../../implementation/408-global-notes.md) and [reader lifecycle record](../../implementation/409-notes-reader-state.md).

#### Reader lifecycle implementation (#409, 2 December 2026)

- `?page=n` restores the first n pages of ten, using the profile list's positive-decimal URL parser. Missing, malformed, zero, negative, fractional or repeated browser page values mean one. Very large values are bounded by the first response's readable `totalPages`, so the browser never sends an excessive page to the API. Anonymous server rendering reads at most 20 pages under a five-second aggregate deadline; the browser completes a deeper requested prefix. Every server read omits cookies and uses `no-store`; no personalized result is serialized into HTML or a shared route cache.
- Show older notes has a real `rel=next` href and adds ten summaries with a synchronous duplicate-request lock. Its label changes while fetching, current cards and count remain, and the URL changes only on success using `replaceState`. A previous-prefix `rel=prev` href remains crawlable. Exhaustion hides the next link. Public failures retain the list and offer the same link as retry. A failed credentialed refresh clears the list/count because continuing authorization is uncertain; retry reloads the same committed prefix without advancing the URL.
- Successful append focuses the first newly added card and announces the count in one polite status region. Browser Back restores the loaded prefix, scroll and card focus. History plus a same-tab storage fallback keep only numeric card ID, scroll offset and list address, never note text, summaries, permissions or totals. Storage denial is harmless. The fallback handles App Router history rewrites; animation-frame restoration follows router focus management. Effect reconnection under Strict Mode/React Activity preserves active public continuations but revalidates credentialed data before redisplay.
- Global card links open the existing detail route with `notesFrom=global` and `notesPage=n`. Only that fixed context can select the global All notes/breadcrumb destination; arbitrary return URLs are not accepted. Profile-origin links retain their existing profile destination. Locale links use the navigation layer, and optional network context is preserved on page, author, detail and return links. The actual network remains deployment-configured, never an authorization query input. All variants retain the existing unparameterized canonical.
- Reader state is local to the keyed component, partitioned by verified server session generation, account, configured network and ownership state. The unused legacy cursor hook and unrestricted placeholder reuse are retired. Wallet connection alone never enables a credentialed reader. The guarded session endpoint is checked before each credentialed page and before committing the prefix; a changed/expired cookie ends that reader. Abort signals, mounted/request identity and generation guards ignore delayed completions after sign-out, account/network changes, retries or unmount.
- Each API request re-resolves live ownership/delegation under #338. Pages carry the opaque `readerScope` described below; mismatched scopes/totals/failure states or duplicate IDs reject an assembled prefix. Credentialed continuations re-read the prefix rather than append onto old permission data. Focus, return from a hidden tab, persisted pageshow and Activity reactivation revalidate before restricted cards or personalized totals redisplay. Pagehide/hidden-tab handling removes those cards/counts before a browser cache can preserve them. An anonymous public prefix holds no restricted data, so focus and tab return do not re-read it; a persisted pageshow still refreshes it. This is request/lifecycle freshness, not a push subscription to chain changes.
- The six-language older/loading labels match the recorded board inventory. Added-count and retry copy are draft interface strings; human linguistic approval remains #410. No footer enablement or native prototype approval is claimed.


#### Release-readiness checkpoint (#410, 2 December 2026)

The footer is **not enabled**. A green first-page fixture suite is not the
Global Notes release gate. The structured [release record](evidence/410-global-notes-release.json)
and [implementation/evidence index](../../implementation/410-global-notes-release.md)
separate implemented first-page checks from blocked integrated journeys.

The retained footer is #259's implementation and single constant. Existing
six-locale off/on tests protect exact Explore order and no header/mobile entry.
A new guard requires every mandatory check and all six named, dated language
approvals before the real constant may be true. Changing a record is not an
approval: the reviewer must inspect its evidence on the tested revision.

Built-version checks use the same standalone packaging as the production image,
with loopback fixture APIs. Anonymous extraction is checked independently of
hydration for public summaries, author/date, localized title/description and
canonical URL, and rejects deliberately unsafe restricted summaries/totals.
Next's inert streamed loading fallbacks are not a second active page: one h1
and heading order are checked again on the hydrated implementation. This is not
a deployed indexability or release-wide link-crawl certification.

#409 was absent from the target when these checks ran; it has since merged
into `release/2.0.0`. The integrated load-more, prefix URL restoration, global
return context, older-page retry and full account/network/delegation
invalidation matrix has not been re-run against it, so those journeys remain
release blockers. Backend visibility tests across multiple authors/roles do not
replace that integrated browser matrix. Do not invent page-2 evidence or expose
the footer.

Native Penpot file metadata read revision **3089** in this run. An attempt to
open the exact page-12 signed-out frame `6a00af24-a337-5254-9dd8-6bb19cfb0231`
in the native viewer timed out; even the capture timed out. No loaded source,
forward destination or Back frame was proven. Password login is disabled by
Penpot; the authorized token was sent only to its API host for read requests during the native attempt.
The historical revision-1856 footer-to-list pass remains historical, not a new
pass. The exact board inventory remains in the adjacent 392 record; current
exports, final header/date/loading variants and page-17 canvas-overlap review
are blocked. Canvas spacing must not be used to diagnose runtime CSS.

English, German, Japanese, Swahili, Vietnamese and Chinese reviewers are all
**pending**: no names, review dates or linguistic corrections were supplied.
Catalog/layout checks do not approve language. No design exception was accepted
by Darlington. Native screen-reader output, complete keyboard/zoom review and
final board parity remain required human checks. No WCAG conformance claim is
made by screenshots or axe scans.

#### Boards, copy and evidence

- **Current source (5 December 2026):** [`1694.io — 17 Global Notes (optimized)`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=a8717060-910c-81f7-8009-0d253c34c12e&page-id=af5349d1-22ba-5460-9974-89229a7fad06), page `17 Global Notes` (108 boards) and page `12 Prototype · Global Notes` (30 boards, five starting points: from the footer signed out, signed in without a delegation, a delegator of Ada Lovelace, Ada as owner, could not load). Revision 73.
- Check: [`checks/global_notes_boards.py`](checks/global_notes_boards.py) with [`checks/test_global_notes_boards.py`](checks/test_global_notes_boards.py); results, renders and the viewer walk are recorded in the `designPass20261205` block of the [board record](evidence/392-global-notes.json).
- The 24 November boards below remain in `1694.io 2.0` (pages 17 and 12) with the defects listed above; only Home's footer link was fixed there.
- [Editable draft, page 17 Notes](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b).
- The adjacent [board inventory and validation record](evidence/392-global-notes.json) contains exact IDs, names, viewports, source/final revisions and evidence references. It is an inventory, not an approval.
- Page 17 has **108 new global-list boards**: nine English states at 375/768/1280/1536 in light/dark; signed-out defaults in de/ja/sw/vi/zh at 375/1280 light and Japanese dark; plus reader-preserving loading-older variants at all four widths in both themes.
- Page 12 has **26 new prototype boards**: six list/request states, three reader-preserving loading states, four contextual author Notes tabs and thirteen contextual note pages. Footer Notes links were wired on existing and new prototype screens. Header/menu/mobile-menu entries were not added. Contextual note pages include Back to Notes.
- Board names follow `Global Notes: <state> — <width> — <theme>`, with a locale suffix for translated defaults. Contextual destinations use `Global Notes / author / <name>` and `Global Notes / note / <title>`.
- **43 native Penpot renderer exports** cover every English state at 375/1280 in both themes, signed-out lists at 768/1536 in both themes, German mobile, and Japanese mobile in both themes. Representative mobile, desktop, wide and locale renders were inspected. The subsequent header/date polish and reader-preserving loading boards are not all re-exported; the inventory records this missing coverage. The local structural check initially reported zero errors; final cached readback has zero missing child references. This does not establish component semantics, visual parity or functional navigation.
- Two rendered/structural findings were fixed: cached cloned text/path coordinates produced blank bodies; the 1536 long-content pair had unequal outer heights. A reader-state review also fixed loading-older navigation that had switched authenticated readers to the signed-out fixture. The native viewer stall remains unresolved.
- Six-language interface copy is draft, not linguistically approved. Use the exact board copy recorded in the evidence JSON, and retain rule 6's English sentences verbatim. Human locale review and final design approval remain open.

#### API and implementation dependencies

**From the design pass of 5 December 2026:** nothing new is asked of the API. The author of each note and the count this reader may see are already in the #407 contract below (`notes[].author`, `total`). For the build, three design changes follow from this pass and belong to #410's parity check: a DRep with no name shows **No name provided** and the ID (the built card shows the ID once, in the name's place); **Show older notes** has the count beside it from 768 px; and the reader sentence sits directly under the lead with **Write a note** after it, which the build already does.

[UI Build 9.1 (#338)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/338) must supply an authorised list summary contract: stable note ID, canonical author DRep ID, available name/image metadata with normal fallbacks, optional handle only under #363, dates/visibility, excerpt and existing attachment/link/tag/reaction/response summary data, readable-only total, stable ordering and ten-item paging. The implemented global-list field names and paging semantics are recorded below (#407). Filter **before** counting and paging; derive permissions from the authenticated session, not caller-supplied stake keys. Apply the same visibility to note detail, attachments and reactions/responses; fail closed when delegation cannot be verified. No restricted titles or totals may leak through list/detail/cache/error behaviour.

#### Global list API contract (#407)

`GET /notes/all` uses #338's optional cookie session and shared reader policy. Unknown query keys (including stake keys, identities, visibility and caller limits) are stripped; no query can widen access. Responses use `Cache-Control: private, no-store` and `Vary: Cookie`. Every request rechecks claimed ownership and live delegation; failed checks return public notes only with `delegationCheckFailed: true`.

| Field                                                       | Contract                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notes`                                                     | At most ten typed summaries, never full note text, upload addresses, reaction voters or response trees                                                                                                                                                                                                                                                                                                   |
| `notes[].id`                                                | Stable numeric note ID                                                                                                                                                                                                                                                                                                                                                                                   |
| `notes[].author`                                            | `{ drepId, voterId, displayName, imageUrl }`: canonical numeric claimed-profile ID for routing; canonical DRep bech32 when available, otherwise null; nonblank metadata name (scalar or CIP-119 `@value`), otherwise voter ID, otherwise numeric profile ID as text; image URL or null for the shared avatar fallback. Only HTTP(S)/IPFS image schemes, no credentials. No handle or ownership assertion |
| `notes[].title`, `excerpt`, `tags`, `sharing`               | Readable title, plain-text excerpt of at most 320 UTF-16 units, tag array, and `everyone` / `delegators` / `myself` for the shared visibility badge                                                                                                                                                                                                                                                      |
| `notes[].createdAt`, `updatedAt`, `publishedAt`, `editedAt` | UTC ISO strings; `editedAt` is nullable. Legacy/only-you notes without a publication timestamp use creation time for `publishedAt`. Editing does not reorder a published note                                                                                                                                                                                                                            |
| `notes[].fileCount`, `linkCount`                            | Live bound note files (including legacy files), and structured links plus legacy link attachments. No response files, pending uploads or deleted attachments                                                                                                                                                                                                                                             |
| `notes[].reactions`, `viewerReactions`, `responseCount`     | Four count keys (`like`, `thumbsup`, `thumbsdown`, `rocket`); at most four kinds reacted to by this session; live responses including reachable replies, excluding deleted branches. Only-you notes return zero counts and no viewer flags                                                                                                                                                               |
| `total`, `totalPages`, `pageSize`                           | Exact readable-only total before paging, its ceiling divided by ten (zero when empty), and literal `10`. No Notes-in-numbers/global statistics                                                                                                                                                                                                                                                           |
| `page`, `hasMore`, `nextCursor`                             | Requested numbered page (default 1), whether another page exists, and the last returned ID when there is another page, otherwise null. Legacy cursor reads return `page: null`                                                                                                                                                                                                                           |
| `delegationCheckFailed`                                     | Explicit failure flag; never a hidden-note count                                                                                                                                                                                                                                                                                                                                                         |

**Audience marker (#409).** Every response also includes `readerScope`, a 64-character lowercase SHA-256 digest of the server-resolved session identity, sorted owned/delegated profile IDs and delegation-check failure state. It contains no raw stake identity and grants no authority. The client uses equality only to reject mixed-audience prefixes, even when two audiences happen to have equal readable totals. It is not a shared cache key or a permission input. Deploy the backend contract before the matching frontend reader.

**Paging/restoration.** `?page=n` returns the nth ten-note page, **not an unbounded cumulative payload**. Accept only positive base-10 integers up to 2,147,483,647; zero, negative, fractional, empty, exponent, repeated and excessive-integer inputs are HTTP 400. An integer beyond the readable end is HTTP 200 with an empty list, the readable total/totalPages and `hasMore: false`. To restore the first n pages, request page 1, clamp n to `totalPages`, then request pages 2 through n in order and deduplicate by stable ID. A zero total requires no further reads. This also handles a beyond-the-end browser URL without issuing n requests. #409 implements URL, cancellation, focus and session lifecycle integration as specified above.

For the transitional list, `currentNoteCursor=<positive int4>&request=before|after` remains supported: exclusive older/newer windows, at most ten nearest notes, returned newest first. Omitted direction means `before`. `hasMore` and `nextCursor` refer to the requested direction (oldest returned ID for `before`, newest for `after`). A hidden/deleted/missing cursor yields the same empty answer and readable total. Mixing numbered and cursor parameters is HTTP 400.

**Ordering and concurrent changes.** Sort by `COALESCE(publishedAt, createdAt) DESC, id DESC`; dates stored as UTC, IDs break ties deterministically. Count and page use one PostgreSQL statement/snapshot. Separate requests do not hold a historical snapshot: inserts, deletions and sharing changes can shift offsets and produce duplicates or omissions across requests. Clients deduplicate and restart from page 1 on refresh; after a session/delegation change discard the old list and revalidate before redisplaying restricted notes. Cursor reads avoid insertion-induced offset shifts, but a removed/hidden cursor deliberately cannot be reused. No unreadable content or totals are preserved as restoration hints.

The backend counts responses/reactions only for the selected cards and returns no child content. The frontend exports validated `getGlobalNotes(page, signal)` and a transitional `getNotes(cursor, direction)` adapter; the legacy response panel loads full detail only on demand. See the [implementation and verification record](../../implementation/407-global-notes-api.md). This data delivery does not complete #410's native-viewer walkthrough, final visual parity, accessibility execution or linguistic approval.

The earlier source inspection at `cc736f28` found unguarded global/detail handlers, caller-provided stake keys, a cursor branch that can replace a visibility predicate, the existing 20-item feed and no normalised author/readable-total response. Those are source observations, not live security tests or proof that the contract has been fixed. Recheck the implementation against current release when writing implementation work. [UI Build 9.8 (#345)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/345) remains the existing global-page implementation dependency, and #259 owns the footer integration. No new implementation tickets are created in this design change. Finish the native prototype walkthrough, remaining visual/locale checks and design approval before the requested `/lido-write-ticket` handoff.


## 4. Who can read what

This is the contract. It is decided **on the server, from the authenticated session**, for every route that returns a note, a count of notes, a note's responses, reactions or attachments, a timeline entry for a note, or a notification about one. The interface only displays the result.

| Reader | Notes shared with **everyone** | Notes shared with **delegators only** | Notes for **only you** |
| --- | --- | --- | --- |
| Signed out | Listed, counted, readable. Reacting and responding ask for sign-in | Not listed, not counted. Told once, without a number, that some notes may be for delegators only, with Sign in. A direct link says the note is for delegators and shows neither title nor text | Not listed, not counted. A direct link: "This note is not available" |
| Signed in, does not delegate to this DRep | Listed, readable; can react and respond | Not listed, not counted, and the tab says why. A direct link names the reader's wallet and who it delegates to, and shows neither title nor text | As signed out |
| Signed in, delegates to this DRep | As above | Listed and counted, each marked **Delegators only**; readable; can react and respond | As signed out |
| Owner of the profile | Listed, marked, with Edit and Delete | Listed, marked, with Edit and Delete | Listed, marked **Only you**, with Edit and Delete. No reactions or responses |

Rules behind the table:

1. **"Delegates to this DRep" is evaluated when the note is opened**, from the chain record of the signed-in wallet's stake key. A reader who stops delegating stops seeing delegators-only notes; one who starts delegating sees those already published. The freshness of that record follows spec 05, section 7.1; when it cannot be checked, restricted notes are withheld and the page says the check failed, rather than guessing either way.
2. **Not listed means not counted.** The count line, "Showing 4 of 12", the response and reaction totals, the timeline, search, notifications and any feed all use the set the reader may see. The boards show 12 notes for a visitor, 14 for a delegator and 15 for the owner of the same profile.
3. **Owner** means the Owner, claimed state of spec 04, section 7, re-checked by the server on every write. While ownership is Checking or Unavailable, owner controls are absent and the list is the visitor's or delegator's list.
4. **A restricted note's title is restricted too.** It does not appear in page titles, breadcrumbs, link previews, notifications to people who may not read it, or error messages.
5. **Responses and reactions inherit the note's visibility.** So do its attachments (S11). A response to a delegators-only note is readable by the delegators and the owner.
6. **"Only you" is unavailable to everyone else, including through a direct link, the API, and the rationale dialogs of spec 07 when opened by anyone but the owner.** To anyone else its address is indistinguishable from one that never existed.
7. Signed out, a delegators-only address and an only-you address answer differently (section 13, item 2). That is a deliberate, limited disclosure: the first confirms a note exists for delegators.

## 5. Notes tab

Boards `Notes …` on page 17, and `Notes` on page 15 inside the profile frame.

The Notes tab lists only the notes of the DRep whose profile it is on (decided by Darlington, 21 November 2026; section 3.1). Notes from all DReps are on the global Notes page.

### 5.1 What a reader sees

1. **Source line.** "Notes are written by this DRep on 1694.io. They are not on chain." It is the first thing under the tab row.
2. **Note cards, newest first.** Each card: the date, and "Edited" with its date when the note was changed; the title as a link; the first lines of the text; "Files: n · Links: n" when there are any; tags; the four reaction counts; the number of responses; **Read note**. A card for a restricted note carries its badge (**Delegators only**, **Only you**) beside the date.
3. **Count and loading.** "Showing 10 of 12" and **Show older notes**. **A page is ten notes** (decided, section 13, item 10): the first load and each Show older notes add ten, or what is left. Loading older notes keeps the list and the button's place, and says "Loading older notes…". The 1536 px boards show a full page of ten; the boards at 1280, 768 and 375 px show four to six notes for space and read "Showing 4 of 12".
4. **The side column** (beside the list from 1024 px, after the list otherwise; section 5.5). First **About notes**, closed by default: opened, it says Written by: the DRep, on 1694.io; On chain: No, a note can be edited or deleted; Sharing: each note is for everyone or for delegators only; Language: shown as written, not translated. Under it **Notes in numbers**: four figures about the notes this reader can read.
5. **What the reader is not shown.** One sentence above the list, under the count, by reader. It is not inside About notes, which is closed by default:

| Reader | Sentence | Action |
| --- | --- | --- |
| Signed out | "Some notes may be shared with delegators only. Sign in to see the ones shared with you." | Sign in |
| Signed in, not a delegator | "Your wallet does not delegate to this DRep, so notes shared with delegators only are not shown or counted here." | — |
| Delegator | "You delegate to this DRep, so notes shared with delegators only are included. They are marked." | — |

The signed-out sentence is shown on every DRep's Notes tab whether or not that DRep has such notes, so it reveals nothing about this one (section 13, item 1).

### 5.2 States

| State | Board | What is drawn |
| --- | --- | --- |
| Loading | `Notes: loading` | The profile frame and tab row at once; placeholders for the list |
| None yet | `Notes: none yet` | "No notes yet. *Name* has not published a note that you can read. Their votes and delegation changes are on the Timeline." The wording does not say whether restricted notes exist |
| Could not load | `Notes: could not load` | "We could not load the notes. The notes service did not respond. The rest of this profile is not affected." Try again |
| Long content | `Notes: long content` | A long DRep name, a 1,284-note count, a title that wraps, an excerpt cut after a set number of lines, thousands separators |
| Coming soon | Not drawn | **Decided by Darlington, 21 November 2026:** "the notes tab can have a coming soon". Before the Notes routes are built, the Notes tab is in the tab row and opens a page in the profile frame with a "Coming soon" badge, the heading Notes and one sentence: "*Name*'s notes will be listed here. Their votes and delegation changes are on the Timeline." It reuses the placeholder of spec 03, section 6.3 (badge, name, one sentence; the board `Notes tab (to design in #242)` on page 15) inside the profile frame, without that pattern's own breadcrumbs and Go to home button, and with the badge reading "Coming soon" where the pattern reads "Page to build later". It requests no notes, shows no count on the tab, and carries `noindex`. It is replaced by the states above when the tab is built |

### 5.3 The owner

Boards `Notes: owner`, `Notes: owner, none yet`, `Notes: owner, note deleted`.

- The ownership band of spec 04 sits above the tabs: "You manage this profile. Changes to profile details end in a transaction. Notes do not." with **Edit profile** and **Write a note**. Write a note is repeated beside the count.
- **Show:** three toggle chips with counts, "Everyone · 12", "Delegators only · 2", "Only you · 1", all on by default. Under them: "You see every note you have written. Other people see a note only if its sharing allows it: everyone, or wallets that delegate to you."
- Every card has **Edit**, **Use as vote rationale** and **Delete**, an only-you card included (section 10). An only-you card says "Only you can see this note, so nobody can respond to it." in place of reactions and responses.
- None yet: "You have not written a note yet", what a note is for, that it is not on chain and can be edited or deleted, and Write a note.
- After a delete the list returns with "Note deleted. “*title*” has been removed. Nobody can open it any more." and the counts already reduced.

### 5.4 Large desktop: two columns

Decided by Darlington on 19 November 2026: "two columns on large desktop". This is read as the **list of notes on the Notes tab**. A note's text keeps its single reading column at every width: it does not read better in two. When he then extended 1536 px to every page, the page for one note and the editor each gained a second pane beside that column; that is section 12.1. Boards `Notes`, `Notes: owner`, `Notes: loading` and `Notes: long content` at 1536 px light, and `Notes` at 1536 px dark.

| Viewport | Layout of the list |
| --- | --- |
| Below 1024 px | One column; the side column (About notes, then Notes in numbers) after the list |
| 1024 to 1535 px, including the 1280 px reference | One column of cards beside the side column (300 px; section 5.5). **1280 px stays one column**: the list column is 852 px there, and two cards of 414 px would wrap most titles to three lines and tags to several rows |
| From 1536 px | **Two columns** of equal width with a 24 px gutter and 24 px between rows, beside the side column (300 px, as below 1536 px; section 5.5). At 1536 px the page margin is 48 px, the content 1440 px, the list 1092 px and each card 534 px |

The 1536 px width was **proposed here and is now decided**: no specification or token defined a width above 1280 px, and content was capped at 1200 px. Darlington confirmed it on 19 November 2026 and extended it to every page, so the header, the profile frame and the footer are 1440 px wide on all five tabs (spec 03, section 2.4; section 13.1, item 13a).

Rules:

1. **Order is row by row.** The newest note is top left, the second top right, the third starts the second row. The notes stay one list in the document in date order and the columns come from a CSS grid, so reading order, keyboard order and screen-reader order are the visual order. No masonry or column-first filling: either would put the third note under the first and break that.
2. **Unequal heights.** The two cards of a row take the height of the taller one. Inside a card the rule, the reaction and response counts and the links sit at the bottom, so those lines align across the row; the spare space is between the text or tags and the rule. Rows are as tall as their content needs and are not equalised with each other.
3. **An odd number of notes** leaves the last card in the left column at its own height, with the right cell empty. A page of ten fills five rows; an odd count comes only from the end of the list or the owner's filter.
4. **Above and below the grid**, at the full width of the list column: the source line, the count, the owner's Write a note button and Show chips, the sentence about what the reader is or is not shown, the Note deleted banner, and Show older notes with "Showing 10 of 12".
5. **Loading** (`Notes: loading` at 1536 px): placeholders in the same two columns, three rows of two, with "Loading notes…". **Loading older notes**: the new placeholders are appended as whole rows under the cards already there; nothing above them moves. Specified, not drawn at this width.
6. **None yet and could not load** are one panel, not a grid, at most 720 px wide, as at 1280 px. Specified, not drawn at this width.
7. **Long content** (`Notes: long content` at 1536 px): the title is cut after three lines and the excerpt after three, as in one column; tags wrap inside the card; a long card makes its row taller and its neighbour takes that height (rule 2). Nothing is narrowed or shortened further because of the second column.
8. Show older notes adds ten, which is five full rows, and moves focus to the first new card (section 12).

### 5.5 The side column: About notes closed, kept in view, and Notes in numbers

Decided by Darlington on 19 November 2026: "collapse the About Note section by default, make it a stick aside. Below it lets add metrics with charts where it makes sense about notes aggregate numbers, 3 or 4." **The figures as drawn are confirmed for now** (Darlington, 21 November 2026; asked whether the side column figures are confirmed as drawn, that is notes by month, reactions by kind, responses and most used tags, with the column holding at its last line in a short window: "This is fine for now"). They are built as this section specifies them; he may revisit them later (section 13.4, item 40). Every `Notes` board on pages 12, 15 and 17 now carries this column. Two states were added to show it: [`Notes: About notes open — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=523236ad-bf26-5f4d-a9b7-4cd71de1bb7d) (also at 375 px light and 1280 px dark) and [`Notes: scrolled, side column in view — 1280 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=1a189291-d658-5a62-9997-beaa074326a2) (also at 1536 px light).

**About notes is closed by default.**

1. The card shows its heading and a chevron. The whole heading row is one button, at least 44 px high, with its open or closed state exposed to assistive technology (`aria-expanded`); Enter and Space work on it.
2. Opened, it shows the four lines it always had: Written by, On chain, Sharing, Language. Opening it pushes Notes in numbers down; nothing is covered.
3. It is closed each time the tab is opened, for every reader, the owner included. The choice is not remembered.
4. The sentence about what the reader is or is not shown (section 5.1, item 5) is above the list, so closing this card hides nothing a reader needs in order to understand the list.

**The column stays in view** from 1024 px.

1. While the list scrolls, the column holds 24 px below the top of the window. The site header is not fixed, so nothing else is allowed for.
2. It stays inside the shared list-and-side-column area: it starts level with the first line under the tab row and stops at the bottom of that area, so it does not ride over the footer. The area is at least as tall as the taller of the list and the side column. With a short list there may be no distance over which to hold the column; ordinary page scrolling must still reach its last line.
3. **A window shorter than the column.** With About notes closed the column is about 830 px tall, taller than many laptop windows; with it open, about 1,080 px. In that case the column scrolls with the page until its last line is 24 px above the bottom of the window and holds there, and scrolling back up brings its top into view again. Every part of it can be reached. It has no scrollbar of its own. Use the column's rendered height, not the illustrative heights above, and re-evaluate when About notes opens or closes, the figures load, the language changes, or the window is resized or zoomed. The 24 px top hold applies only when the whole column fits with the top and bottom clearances.
4. Below 1024 px nothing is held in place: About notes, closed, then Notes in numbers follow the list, at most 560 px wide.
5. In the document the list comes first and the column after it, at every width. Holding the column in view changes no reading or keyboard order, and moves no focus.

**Notes in numbers.** One card, four figures, each with the plainest chart that fits it.

| Figure | Number | Chart |
| --- | --- | --- |
| Notes published | The total readable by this reader before the owner's Show chips are applied; it matches the list total when all chips are on | Six columns, one for each of the last six calendar months (UTC), the current month last. Each column has its number above it and its month under it. A month with no note keeps its place, with 0 |
| Reactions | All reactions on those notes. Reactions on responses are not counted | Four bars, one for each kind in the order the cards use (heart, thumbs up, thumbs down, rocket), each with its number. The longest bar is the largest kind |
| Responses | All responses on those notes, replies included | One bar: "Notes with a response", with "11 of 12". Under it "Average per note": the total responses (replies included) divided by all readable notes, including those with no response and the owner's only-you notes, to one decimal |
| Most used tags | None | Up to four tags by the number of notes that carry them, each with that number. Ties are in alphabetical order. A long tag is cut with an ellipsis and its full text is available to assistive technology and on hover |

Rules:

1. **Not listed means not counted.** Every figure covers exactly the notes this reader may read before the owner's Show chips are applied (section 4): on the boards 12 signed out or not a delegator, 14 for a delegator, 15 for the owner. The card says "Counts cover the notes you can read."; for the owner, "Counts cover every note you have written." No figure may let a reader work out that restricted notes exist.
2. An only-you note counts for its owner in Notes published and in the tags, and has no reactions or responses.
3. The figures are for all the notes of that set. They do not follow how many are loaded, nor the owner's Show chips. A filtered list total may therefore differ from Notes published. If the chips leave no matching notes but readable notes still exist, keep the side column and its unfiltered figures; this is not the no-notes state of rule 7.
4. **Nothing is read from a chart alone.** Every bar and column has its number as text beside it. The charts are decoration for assistive technology: the numbers and their labels are the content, in the order of the table. One colour for the bars on a neutral track; no meaning is carried by colour. No tooltip, no animation, nothing to click: a tag here is not a link, because there is no list of notes by tag.
5. Numbers and month names follow the reader's language. Tags are what the DRep typed and are not translated.
6. With no tags at all, the Most used tags block is left out. A kind of reaction with none shows 0 and an empty track.
7. The card loads with the list. While the notes load, when there are none, and when they could not load, the side column is not shown, as before. If the list loads and the figures do not, the card says "The figures could not be loaded." and the list is unaffected. That last case is specified, not drawn.
8. The figures on the boards are invented sample data.
9. All figures use the same current readable set. Deleted notes and removed responses do not contribute; a note with only removed responses has no response for this count. The monthly chart groups notes by their original publication date, not their edit date, into UTC month boundaries; the total is all-time and need not equal the six columns' sum. Count each note at most once per tag. If the readable set becomes empty, hide the column as in rule 7 rather than dividing by zero.

At 1536 px the column keeps its 300 px beside the two columns of cards (section 5.4).


## 6. One note

Boards `Note …` on page 17.

### 6.1 Reading

In order: the line "Note · written by the DRep, not on chain"; the title; the date and "Edited" date; the author row (avatar, name, DRep ID shortened, **View profile**); the text; **Attachments**; **Links**; **Tags**; reactions; responses.

- The text is the author's Markdown, rendered: headings, paragraphs, lists, emphasis, links. It is shown in the language it was written in. Markup that could run script is never rendered; links written by the author open in a new tab and are marked ↗. The rules on raw HTML, sanitising, links, headings and images are the ones written in section 6.3: since 20 November 2026 a note's text and a response allow the same elements, and a note differs only in having attachments. Headings in the text start at `h4` (section 12). An image written into the Markdown is shown only when it is a 1694.io upload (section 6.3, rule 5); an image address on any other host is shown as typed and not loaded (S13).
- An image attachment is shown in the page with its caption; any other file is a row with its name, type and size and **Download**. Each link is its text with ↗ and the host it leads to underneath, so the destination is visible before the click (the handoff rule of spec 07, section 8).
- **Who can read this** (side card from 1024 px; below the text otherwise): the badge and one sentence. Everyone: "Everyone, signed in or not." Delegators only: "Wallets that delegate to *Name* when they open it, after signing in. Nobody else sees its title or text." Only you: "Only you. It is a private draft: nobody else can open it, and it is not on your Timeline."
- Long content (`Note: long content`): a three-line title, an unbroken address that wraps inside the column, a file name shortened in the middle with the full name available to assistive technology, counts above a thousand.

### 6.2 Reactions

Four toggle buttons, each an icon with its count: like, thumbs up, thumbs down, rocket. One wallet can set each kind once. A reaction of the reader's own is shown pressed, by a heavier outline and tinted fill as well as colour. Signed out, the counts are visible, "Sign in to react or respond." sits under them, and pressing one opens sign-in and then applies the reaction (spec 04, section 6). A reaction that fails to save returns to its previous state and says so. Only-you notes have none.

### 6.3 Responses

- Heading "Responses (8)". Each response: who wrote it, the date, the text, a like count, **Reply**. The writer is shown as a shortened stake address; as a name with a **DRep** badge when the wallet owns a claimed DRep profile; with an **Author** badge when it is the note's author; with **You** on the reader's own.
- Replies sit one level in under the response they answer. A reply to a reply joins the same level. The count in the heading includes replies.
- The page shows the first responses and **Show n more responses**; when all are shown there is no such control.
- Signed out: **Sign in to respond**. Signed in: **Write a response**, a text box, the line "Anyone who can read this note can read your response. It is shown with your stake address, and you can remove it later.", and **Send response**, disabled while the box is empty.
- Sending (`Note: sending a response`): the box is locked and reads "Sending…". Failed (`Note: response not sent`): "Your response was not sent. Your text is still in the box. Check your connection and try again." with Try again. The text is never cleared by a failure.
- None yet (`Note: no responses yet`): "Nobody has responded yet." Could not load (`Note: responses could not load`): "We could not load the responses. The note itself is complete." with Try again; the note stays readable.
- **Remove** appears on the reader's own responses only. The dialog `Note: remove a response` quotes the response, says "It is removed for everyone, with any replies to it. This cannot be undone.", and offers Remove response and Cancel.
- A response is written in Markdown and shown formatted (below). The five English `Note` boards (the default state at 1280, 768 and 375 px) and `Note` on the prototype page show one: strong emphasis, a list of two points and a link.

#### Formatting in a response

Decided by Darlington on 19 November 2026: "Yes, markdown in responses" (section 13, item 11). **Amended by his decisions of 20 November 2026 (section 13.4):** "confirm, lets include headings and images, lets remove the character limit". A response allows the same Markdown as a note's text, headings and images included; nested lists are allowed too ("yes, allow nested list"); there is no character limit or counter shown to the writer; images are 1694.io uploads only; headings start at `h4`. The smaller set, the one-level list rule, the 2,000-character limit and the counter that this section first proposed are withdrawn. Build tickets [#342](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/342), [#343](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/343), [#344](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/344), [#348](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/348) and [#365](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/365) carry the same rules.

A response is stored as the Markdown the reader typed and is shown rendered. It allows **the same set as a note's text**:

| Element | In a note (section 6.1) | In a response |
| --- | --- | --- |
| Paragraphs and line breaks | Yes | Yes |
| Strong and emphasis (`**bold**`, `*italic*`) | Yes | Yes |
| Links, `[text](https://…)` and a bare `https://` address | Yes | Yes |
| Bulleted and numbered lists, nested lists included | Yes | Yes, as in a note |
| Headings | Yes, starting at `h4` (section 12) | Yes, starting at `h4` |
| Images | Yes, only a 1694.io upload (rule 5); any other address is shown as typed. A note also has attachments (section 7.1) | Yes, only a 1694.io upload (rule 5), added from the response box (rule 13) |
| Block quotes, code, tables, rules | No | No |
| Raw HTML | Never rendered | Never rendered |
| Players, cards or frames made from a link | No | No: a link stays a link |

Why the same set is safe. A response is written by any signed-in wallet onto a page that belongs to someone else. Two rules keep that page the DRep's: a heading from Markdown is never above `h4`, so `h1` to `h3` stay the page's own outline (section 12; spec 03, section 2.2.1); and an image is loaded only from 1694.io's own storage through the 1694.io API, so nobody can put a request to a server of their choosing on a DRep's note. Notes and responses use **one renderer and one allow-list**, so there is one place to test.

1. **Outside the set means shown as typed.** Anything the list above does not allow is displayed as the characters the reader wrote, never interpreted and never silently dropped: `<b>no</b>` appears as "&lt;b&gt;no&lt;/b&gt;", a table as its pipes and dashes, and an image on another host, `![chart](https://example.org/…)`, as that text. The reader can see what happened and nothing runs.
2. **Sanitised output.** After rendering, the result passes an allow-list sanitiser: the elements `p`, `br`, `strong`, `em`, `a`, `ul`, `ol`, `li`, `h4`, `h5` and `h6`, and `img` with `src` and `alt` alone and only when `src` is a 1694.io upload; on `a` only `href` plus the attributes the site adds itself. No `style`, `class`, `id` or event attribute written by a reader survives. The sanitiser is the last step before the page, so a fault in the Markdown parser cannot let markup through.
3. **Links are rendered safely.** Only `https://` destinations become links, the rule the note's Add a link dialog already states (section 7.1); `javascript:`, `data:`, `http:` and every other scheme stay text. A link opens in a new tab, carries `rel="noopener noreferrer nofollow ugc"`, and is marked ↗, in the text and in its accessible name ("opens in a new tab"). The full destination is available on hover and on focus before the click.
4. **No scripts and no embedded content.** No `script`, `iframe`, `object`, `embed`, `video`, `audio`, `svg` or form element is ever produced from a note's text or a response, and an `img` only under rule 5. A link to a video, a PDF or a governance action is a link (S13).
5. **Images: 1694.io uploads only** (decided by Darlington, 20 November 2026: "yes from 1694.io, well our rustfs storage"; this replaces the earlier rule that no image is shown). An image written as `![text](address)` in a note's text or in a response is shown as an image only when the address is a 1694.io upload: a file held in the project's RustFS object storage, in a private bucket with no public address, and always served through the 1694.io API, which checks that the reader may read the note before it sends the file ("serve files through our API, which checks the reader, and not from a public storage address"). This holds for every note, those shared with everyone included. **Its own uploads only** (decided by Darlington, 21 November 2026, asked "Can one note or response show another's image?" in [!541, note 51948](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/541#note_51948): "No"): a text shows a 1694.io upload as an image only when the upload is tied (rule 13; section 7.1) to that same note or to that same response; the address of any other upload, another note's attachment or another response's image included, is shown as typed. The reader check is made against the note the upload is tied to, through its note or through its response, never against the page that shows it. An address of the form `/attachments/<name>`, used before the move to RustFS, keeps working (decided by Darlington, 20 November 2026): the API redirects it to the file's new address or serves the same file itself, after the same reader check, and it counts as a 1694.io upload here, under the same rule: it is shown as an image only in the text it belongs to. **An old upload with no recorded note or response is never shown as an image; its file is kept, and the build reports how many there are** (decided by Darlington, 21 November 2026; asked whether old uploads with no recorded note are never shown as images, with the file kept and the count reported: "yes"). He added the same day: "There are no pictures in older notes". The rule stands whatever the count turns out to be; the count on Preview is a confirmation step for the builder, not a blocker, and nothing further waits on him. A file whose text cannot be determined is not guessed at. An image address on any other host, or on any other path of 1694.io, is shown as typed and not loaded. The check is made on the parsed address, not on a prefix of the text. No hot-linking and no proxy: reading a note makes no request to an address a writer chose until the reader follows a link. An image carries its `alt` text and is sized to the text column.
6. **Length: no limit shown to the writer** (decided by Darlington, 20 November 2026: "lets remove the character limit", then "ok, give it a sensible ceiling"). A response is at least one character that is not white space (existing). There is no user-facing character limit and no counter. Two technical ceilings exist on the server only: a response over **50,000 characters** of Markdown source is refused, the same ceiling as a note's text (section 7.1), and a request body over **256 KB** on the response and reaction routes is refused, each with a plain message and nothing stored. The box says "This response is too long to send. The most the server accepts is 50,000 characters." only if the ceiling is ever reached.
7. **The hint.** Under the box, tied to it as its description, one line about Markdown, then the line about who can read the response. **Decided (Darlington, 20 November 2026: "ok"):** the hint reads exactly: `Markdown works here: headings, bold, italic, lists and links. Use "Add an image" for pictures.` The same line sits under the budget proposal comment box (spec 09). Drawn at revision 1693 ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): every board with a response box carries this line, character for character, and no board still reads "Images and HTML are not shown."
8. **Preview.** Once the box has text, **Preview** appears beside **Send response**. It replaces the box with the response as it will be shown, through the same renderer and sanitiser as the list; the control then reads **Edit** and Send response stays where it is. Nothing is sent by previewing. A response cannot be edited after it is sent, only removed, which is why the preview is kept from the existing editor. The Preview link is drawn; the preview itself is specified and not drawn.
9. **The same text elsewhere.** The remove dialog quotes the response as plain text with the formatting marks removed. A notification about a response never carries its text (existing: it names the writer only).
10. **Semantics.** A list is a list, strong and emphasis are `strong` and `em`, and a reply's formatting follows the same rules as a response's.
11. **Responses stored before the build** are shown through the same rules. One that holds a heading shows it at `h4` or lower from then on; HTML is shown as typed; a stored image address is shown as an image only if it is a 1694.io upload under rule 5, otherwise as typed. Stored text is not rewritten.
12. **The server decides** (section 2.1; section 14, items 7, 8 and 12). A response is accepted only from a session that may read the note, with the writer taken from the session (S6). The server applies the technical ceilings of rule 6 and stores the source; it fetches no image and runs no image proxy; no route returns response or note text as HTML that has not been through the sanitiser, so a client that renders nothing itself is still safe. **Rate limits** (decided by Darlington, 20 November 2026): each person, identified by the session's stake key, may send at most 10 responses and 60 reactions a minute; a reply counts as a response; over the limit nothing is stored and the answer is a plain message ("You are doing that too quickly. Wait a minute and try again."). **Upload quota** (decided by Darlington, 21 November 2026, asked "Upload quota: 20 uploads an hour and 100 MB of unused uploads per person.": "this is fine"): each person, identified by the session's stake key, may upload at most 20 files an hour and hold at most 100 MB of uploads not yet tied to a note, a response or a comment; over either limit the upload is refused with status 429 and a plain message of its own, "You have reached the upload limit. Try again later." (decided by Darlington, 21 November 2026), and nothing is stored. It applies to uploads from the note editor, from the response box (rule 13) and from the comment box of a budget proposal ([spec 09](09-budget-proposals.md), section 14.2). The same checks answer a request made outside the interface.
13. **Add an image** (required by rule 5; drawn at revision 1693, as the last sentences of this rule say; build ticket [#365](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/365)). Beside Preview, a button **Add an image** opens the file picker for PNG, JPG, GIF and WebP, images only, up to 10 MB. The file is uploaded to 1694.io, and `![](address)` is placed at the cursor with the 1694.io API address of the upload. Pasting or dropping an image into the box does the same. While it uploads the button reads "Uploading…" and Send response waits. Refusals are shown under the box and leave the text untouched: "The file is 14.2 MB. The limit is 10 MB.", "Only PNG, JPG, GIF and WebP images can be added to a response." and "The image could not be uploaded. Your text is still in the box." with Try again. In the comment box of a budget proposal the second refusal names that box: "…can be added to a comment." (decided by Darlington, 22 November 2026; spec 09, section 14.2, item 6). The uploader is the session's wallet and must be allowed to read the note; an only-you note takes none. An upload is tied once and never re-tied (decided by Darlington, 21 November 2026; rule 5): to the note it was attached to, or to the response it was uploaded for, when that response is sent, and only when the writer of that text is the uploader and the upload was made for that same note. An upload address that does not meet this is stored in the text as typed, ties nothing and is shown as typed. An uploaded image is removed with the response it is tied to and with the note, and is removed after 24 hours if no response refers to it; "refers to it" means the response the image was uploaded for, so another text that holds its address neither keeps it nor loses it. Preview shows the writer's own not-yet-tied uploads for this note. The comment box of a budget proposal gets the same **Add an image** (decided by Darlington, 20 November 2026); it is specified in [spec 09](09-budget-proposals.md), section 14, not here. **As drawn at revision 1693** ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)): one control serves both boxes. **Add an image** is a text button with the image icon beside Preview. While a file uploads it reads "Uploading…" with a spinner and Send response is disabled. A refusal is in red under the box, above the hint, and Try again sits beside the third refusal (under it at 375 px). Where the row cannot hold Send response, Preview and Add an image (every 375 px board, and the reply box), the two links go under the button. Boards `Note: adding an image`, `Note: image too large`, `Note: image not an accepted type` and `Note: image not uploaded`; a rendered response with headings from `h4`, an uploaded image and a list two deep is on `Note: response with headings and an image` (section 16).

### 6.4 When the note cannot be shown

| Situation | Board | What is drawn |
| --- | --- | --- |
| Delegators-only note, signed out | `Note: for delegators, signed out` | The author row; a **Delegators only** badge; "This note is for delegators. *Name* shared it with their delegators only. Sign in with a wallet that delegates to this DRep to read it. Its title and text are not shown to anyone else." Sign in, All notes. The breadcrumb ends in "Note" |
| Delegators-only note, signed in, not a delegator | `Note: for delegators, not a delegator` | "This note is for *Name*'s delegators. You are signed in with *address*, which delegates to *other DRep*, so its title and text are not shown to you." All notes. No Sign in, because signing in is not what is missing |
| Only-you note opened by anyone else; deleted note; wrong address | `Note: not available` | "This note is not available. It may have been deleted, it may not be shared with you, or the address may be wrong." All notes. One message for all three, so that it does not say which |
| Loading | `Note: loading` | "Loading note…" and placeholders |
| Could not load | `Note: could not load` | "We could not load this note. The notes service did not respond. The note has not been changed or removed." Try again, All notes |

After signing in from the first row, the reader returns to the same address and sees the note, the second row, or the third, according to section 4.

### 6.5 The owner on a note

Boards `Note: owner`, `Note: only you`, `Note: just published`, `Note: changes saved`.

- **Who can read this** gains **Change who can read it**, which opens Edit at the sharing choice.
- **Manage this note**: **Edit note**; **Use as vote rationale** with "A rationale is public and permanent. The note itself stays as it is." (section 10); and **Delete note**, set apart below a rule. On an only-you note the sentence reads "A rationale is public and permanent, even when it is made from a note only you can see. The note itself stays private." Below 1024 px Edit note and Delete note are also links under the author row.
- An only-you note has no reactions or responses and says why: "Only you can see this note, so there are no reactions or responses. Share it with everyone or with delegators to publish it." Its Manage card offers the same three actions as any other note (decided 19 November 2026; until revision 824 the rationale button was absent here).
- **Note published** (success banner): "It is shared with everyone and is on your Timeline and Notes tab. Your delegators have been notified." The second and third sentences follow the sharing chosen.
- **Changes saved**: "Readers see the new text straight away. The note is marked as edited, with today's date."

## 7. Writing and editing

Boards `Write a note …` and `Edit note …` on page 17. One page, one column of fields, one primary button. Nothing here is a transaction: the side card **Before you publish** says "Not on chain: 1694.io stores the note. No transaction and no fee", "Can be changed: edit or delete it at any time", "Responses: signed-in readers can react and respond", "Vote rationale: a rationale is public and permanent. A note can be turned into one later".

### 7.1 Fields

| Field | Rule | Shown with |
| --- | --- | --- |
| Title | Required, 3 to 255 characters (existing limits). Unique among this DRep's notes (section 13, item 8) | A counter, "47 / 255"; "3 to 255 characters." |
| Note | Required, at least 10 characters (existing) and at most 50,000, a technical ceiling enforced on the server with no counter in the form (decided 20 November 2026, the same ceiling as a response). Markdown. **Write** and **Preview** tabs; Preview says "This is how readers will see the text. Attachments and links are listed under it." | "Markdown is supported. At least 10 characters. The note is shown in the language you write it in." |
| Attachments | Optional. **Attach a file**: PNG, JPG, GIF, WebP or PDF, up to 10 MB each. **Add a link**: text and an address that starts with `https://` | Each as a row with its name, type and size or host, and Remove |
| Tags | Optional. Typed and added with Enter; removed with ×, or Backspace in an empty box. Two tags are the same tag when they match after trimming, collapsing runs of spaces to one and ignoring case; the form saved first is the one shown (decided 20 November 2026) | "Type a tag and press Enter" |
| Who can read this note | Required, one of three, as radio rows with a sentence each (below) | — |

| Choice | Sentence |
| --- | --- |
| Everyone | "Anyone, signed in or not. It appears on your Timeline and Notes tab." |
| Delegators only | "Wallets that delegate to you when they open it, after signing in. Nobody else sees its title or text." |
| Only me | "A private draft. Nobody else can open it, and your delegators are not notified." |

Under the choice: "Your delegators are notified when a note is published for everyone or for delegators only." The existing radio group pre-selects nothing; the boards show Everyone selected on a new note. The build starts on Everyone and never changes a choice the writer has made.

The list of file types is one list, used by the picker, the message and the server (S11). SVG is not accepted because it can carry script.

### 7.2 Problems to fix

Board `Write a note: problems to fix`. Checking happens when Publish is pressed, and on a field once it has been left with an error.

- A summary at the top, focused and announced: "Three things to fix before you can publish", listing each with a link to its field.
- At the field: "You already have a note with this title. Change it so readers can tell the two apart."; "Write at least 10 characters. You have written 4."; "“scan-of-minutes.pdf” was not attached. The file is 14.2 MB. The limit is 10 MB."
- A file of the wrong kind (`Write a note: file not attached`): "“call-recording.mov” was not attached. This kind of file is not accepted. Attach a PNG, JPG, GIF, WebP or PDF." The rest of the form is untouched.
- An upload in progress (`Write a note: attaching a file`) shows its percentage and a way to cancel it. Publish waits for it or says that it is waiting; it never publishes a note with a file missing silently.
- A title that is taken is known only when the server answers. That answer returns the writer to the form with the same summary and nothing lost.

### 7.3 Publishing

1. **Publish note** (`Write a note: publishing`): the form is locked, the button reads "Publishing…", and a line says "Publishing your note…". A second press does nothing; a note is never created twice.
2. **Published**: the owner lands on the note's page with the Note published banner (section 6.5). This replaces today's move to the edit form (decided by Darlington, 19 November 2026; section 13, item 4). The device draft is cleared only now.
3. **Could not publish** (`Write a note: could not publish`): "We could not publish your note. Nothing was lost: your text, attachments and sharing choice are still here. The notes service did not respond." with Try again. A slow answer stays in Publishing; it becomes a failure only on an error or after 30 seconds (decided by Darlington, 20 November 2026: a slow publish gives up after 30 seconds, with a retry and the draft kept), and then says the note may or may not have been published and offers to check, so that a retry cannot create a duplicate.
4. Publishing with **Only me** saves the note for the owner alone. With Only me chosen the button reads **Save for only me**, not Publish note (decided by Darlington, 20 November 2026; drawn at revision 1693 on `Write a note: only me` and, for Edit note, on `Edit note: only me`: section 7.4); the success banner then says it is visible only to you and not on the Timeline.

### 7.4 Editing

Boards `Edit note`, `Edit note: saving`, `Edit note: sharing more widely`, `Edit note: only me`, dialog `Note: share with everyone`.

- The page states what exists: "Published on 7 July 2026 and last edited on 9 July 2026. Shared with delegators only." The fields hold the note as stored. The primary button is **Save changes**; with Only me chosen it reads **Save for only me**, as on Write a note (section 7.3, item 4). Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): Only me decides the label on Edit note too; section 13.5, row 7; drawn on `Edit note: only me`. **Cancel** returns to the note; **Delete note** is a separate, quiet control.
- "Delegators are not notified again when you edit a note." The note shows "Edited" and the date to every reader afterwards.
- **Sharing more widely.** Changing a delegators-only note to Everyone shows a warning at the choice: "This note will become readable by everyone. It was shared with delegators only. After you save, anyone can read it and its 3 responses, signed in or not, and it appears on your public Timeline." Save changes then opens **Share this note with everyone?**, which names the note and adds "People who responded wrote for delegators only." **Share with everyone** saves; **Keep delegators only** returns to the form with the choice put back (section 13, item 6).
- **First publication of an only-me note.** Changing Only me to Everyone or Delegators only is the note's publication: it is confirmed by the Note published banner, the note joins the Timeline, and delegators are notified once. The existing update route notifies nobody, so this is a build requirement.
- **Sharing more narrowly** (Everyone to Delegators only or Only me) needs no confirmation. The note leaves the lists of readers who may no longer see it; links they hold answer as section 6.4. The form says that copies people have already read or been sent cannot be recalled. This sentence is specified here and not drawn.
- Saving (`Edit note: saving`): "Saving your changes… This can take a few seconds. Keep this page open; you will be taken to the note when it is done." A failed save keeps the form and says so in the words of section 7.3.
- If the note was changed or deleted elsewhere while the form was open, saving does not overwrite silently: the owner is told and offered the current version. Specified, not drawn; it needs a version or timestamp check.

### 7.5 Leaving

Dialog `Note: leave without publishing`: "Leave without publishing? Your note has not been published. We keep what you wrote on this device, so you can carry on later from Write a note." **Keep writing** (primary) and **Leave**. It is asked on Cancel, on any in-site link and on closing the tab when the form differs from what was last published or restored. On Edit the wording is about unsaved changes to a published note, and an edit keeps a device draft too, in the same store as a new note, offered again when the owner returns to that note's Edit page (decided by Darlington, 20 November 2026; section 8, rule 1).

### 7.6 Who can open the editor

| Situation | Board | What is drawn |
| --- | --- | --- |
| Signed out | `Write a note: signed out` | "Sign in to write a note. Notes are written by the DRep who owns a profile. Sign in with the wallet that controls your DRep ID. Anything you have already written on this device is kept." Sign in |
| Signed in, no claimed DRep profile | `Write a note: no DRep profile` | "Only the owner of a DRep profile can write notes. You are signed in with *address*. That wallet does not control a DRep ID with a claimed profile on 1694.io." Claim a DRep profile, Switch account |
| Edit opened by someone who is not the note's owner | Not drawn | The `Note: not available` message of section 6.4. The form is never filled with a note the reader may not edit |
| Ownership still being checked, or the check failed | Not drawn | The Checking and Unavailable states of spec 04, section 7: no form until it is known |

The server enforces all four (S4, S5). The page states are a courtesy on top of that, not the control.

## 8. Drafts and interrupted work

There is no separate draft on the server (section 13, item 3). Two things together are the draft:

- **Only me** is the saved, private draft: a note stored by 1694.io that only its owner can open, listed in the owner's Notes tab, editable from any device.
- **The device draft** holds what has been typed and not yet published or saved: title, text, tags, links, the sharing choice and the list of attachments already uploaded. It is written as the owner types, at most a few seconds behind.

Rules, following spec 06, section 7:

1. The device draft is scoped to the account, the DRep, the network and, for an edit, the note. It never appears under another account. On an account change in the wallet, writing to it stops and spec 04, section 6 applies.
2. It is restored when the editor opens (`Write a note: draft restored`): "Draft restored. We kept what you wrote in this browser on this device on 7 July 2026 at 14:02 UTC. It is saved only here: it is not on 1694.io, has not been published, and nobody else can see it." with **Discard this draft**. The time follows the reader's preferences (spec 04, section 15).
3. It is on this browser only, is not a backup, and is lost if site data is cleared. **The editor says so at all times** (Darlington, 19 November 2026; build tickets #349 and #350): directly above the buttons, on every state of Write a note and Edit note, a status line reads "Draft kept in this browser only. Unsent changes are saved only in this browser on this device. They are not on 1694.io until you publish. They are lost if this browser's site data is cleared." On Edit note it reads "Unsaved changes kept in this browser only. Unsaved changes are saved only in this browser on this device. They are not on 1694.io until you save. They are lost if this browser's site data is cleared." The last sentence of each was **decided by Darlington on 21 November 2026** ("Yes, it should say that."). The line is not an alert, is not dismissible, and is shown before anything has been typed. Drawn at Penpot revision 998 without the last sentence and at revision 1693 with it ([#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367)), on all 56 Write a note and Edit note boards that show the form. At 375 px the line takes four lines in English and five in German and Japanese, above the buttons. On the German, Swahili, Vietnamese, Japanese and Chinese boards the added sentence is an unreviewed draft translation. The Leave dialog's promise ("so you can carry on later") is made only when the write succeeded; if storage is refused or full the dialog says the text will be lost and offers to copy it.
4. It is cleared on publish, on a successful save, and on Discard. Never on a failure.
5. **Session ended** (dialog `Note: session ended`): "Your session has ended. You were signed out after two weeks, or your wallet changed account. Your note has not been published. Your text is kept on this device. Sign in again with the same wallet and it will be here, with its sharing choice. Attachments that had not finished uploading need to be added again." Sign in again, Close. Signing in returns to the editor with the draft restored.
6. Files are uploaded before the note exists. A file uploaded for a note that is never published must not stay reachable: the build removes uploads that no note refers to 24 hours after they were uploaded (decided by Darlington, 20 November 2026), and serves none of them to anyone but the uploader meanwhile.
7. The draft holds no token, signature or key.

## 9. Delete

Dialogs `Note: delete` and `Note: could not delete`; result `Notes: owner, note deleted`.

- Reached from **Delete** on an owner's card, **Delete note** on the note and on Edit.
- The dialog: "Delete this note?", the note's title, "Deleting is permanent. The note is removed from your Notes tab and your Timeline for everyone, together with its 8 responses and its reactions. It cannot be restored." and "A vote rationale made from this note is not affected. It is on chain and stays there." **Delete note** (destructive) and **Cancel**; focus starts on Cancel.
- Delete is a hard delete of the note, its responses, their reactions and its attachments (section 13, item 5). Afterwards the address answers "This note is not available" to everyone, the owner included.
- Failure: "The note was not deleted. The notes service did not respond. The note is unchanged and still visible." with Try again and Cancel.
- Notifications already sent about the note are withdrawn: they are removed in the same operation as the note, so nobody is left holding one that leads to "This note is not available" (decided by Darlington, 20 November 2026).
- Owner only, checked on the server (S4, S8).

## 10. Notes and vote rationales

Spec 07, section 9 owns the rationale dialogs. The difference it draws is repeated wherever a note is written or managed:

| | Note | Rationale |
| --- | --- | --- |
| Where it lives | Stored by 1694.io | A metadata file referenced by the vote's on-chain anchor |
| Who can read it | Everyone, delegators only, or only you | Anyone, permanently |
| Can it change | Edited or deleted at any time | Not withdrawn. Replacing one is another vote transaction |
| Cost | None. No transaction | A transaction with a network fee: the vote is sent again with the same choice |

What this document adds to spec 07:

- **Entry points.** "Use as vote rationale" is on a timeline note entry (spec 07) and in **Manage this note** on the note's page (section 6.5). Both open spec 07's `Rationale: choose a vote`.
- **The owner's list.** `Rationale: choose a note` lists **all** the owner's notes, newest first, with title, date and sharing: everyone, delegators only, and only you.
- **An only-you note can be the source of a rationale** (decided by Darlington, 19 November 2026: "an only-you note can be a rationale"). It is listed in `Rationale: choose a note` as "Only you can see it", and Use as vote rationale is on its card and its page. The review step is `Rationale: review, note only you` (spec 07, section 9): "Only you can see this note. As a rationale, its text becomes public", that the text is anchored on chain and cannot be withdrawn, that the note itself stays private, and the same acknowledgement as for a delegators-only note, without which Publish stays disabled. Publishing changes nothing about the note: it stays only-you, stays off everyone else's lists, and its address stays unavailable to everyone else (section 4, rule 6). The rationale does not name or link the note.
- **Nothing links back automatically.** Turning a note into a rationale copies its text at that moment. The note is unchanged, stays editable and deletable, and keeps its sharing. Editing or deleting it afterwards does not change the rationale, and the Delete dialog says so.
- **A delegators-only note becomes public text as a rationale.** Spec 07's `Rationale: review, note not public` requires an acknowledgement. The note itself stays delegators-only. The same pattern serves the only-you note above; a note shared with everyone needs no acknowledgement beyond the standing warning.
- **A note does not go on chain by being published**, whatever its sharing. Darlington's direction of 19 November, "Rationales goes directly on chain", is about rationales; nothing in this document sends a note to the chain.

## 11. State matrix

Required behavioural coverage. A row is drawn on page 17 unless it says otherwise.

| Surface | States | Key assertion |
| --- | --- | --- |
| Notes tab (11; four of them also at 1536 px) | Default (signed out); delegator; signed in, not a delegator; owner; none yet; owner, none yet; loading; loading older notes; could not load; long content; owner, note deleted | Not listed means not counted. A failure leaves the profile frame usable. Empty does not reveal whether restricted notes exist |
| One note (17) | Default (signed out); signed in; owner; delegators only; only you; for delegators, signed out; for delegators, not a delegator; not available; loading; could not load; no responses yet; responses could not load; sending a response; response not sent; long content; just published; changes saved | A restricted note's title and text never reach a reader who may not see them. A failed response keeps its text |
| Editor (14) | Write a note; draft; preview; problems to fix; attaching a file; file not attached; publishing; could not publish; draft restored; signed out; no DRep profile; Edit note; Edit note: sharing more widely; Edit note: saving | Nothing typed is lost by a failure, a sign-out or a refused file. Not on chain is said before publishing |
| Dialogs (7) | Add a link; leave without publishing; delete; could not delete; session ended; share with everyone; remove a response | The safe choice is the one focus starts on for delete, remove and share |
| Specified, not drawn | Reaction failed to save; delegation could not be checked; narrowing the sharing; note changed elsewhere while editing; Edit opened by a non-owner; storage refused for the device draft; rate limits; a response over the length limit; emphasis in italics and a numbered list in a response | Each has its words in sections 4 to 9 |
| Reused | Sign-in, account changed, wrong network, ownership Checking and Unavailable | Spec 04, sections 4 to 7 |

## 12. Responsive, accessibility and localisation

Use spec 03's roles and components. Light and dark. Reference widths 1280, 768 and 375 px with no page-level horizontal scroll, and the large-desktop width of 1536 px: the Notes tab's list has two columns there (section 5.4), and the note, the editor and the dialogs are section 12.1.

- From 1024 px the list or the note sits beside its side cards; below, About notes and Notes in numbers follow the list, and on a note Who can read this and Manage this note follow the text, before reactions. The reading column is at most 720 px wide.
- Breadcrumbs from 768 px; a back link below. The five profile tabs become the "Section" select below 768 px (spec 06).
- Buttons in a dialog and the editor's Publish and Cancel are full width and stacked at 375 px, primary first. Dialogs are sheets within the viewport and scroll inside themselves when tall.
- Reaction buttons wrap to a second row rather than shrink. They are drawn 36 px tall; text links such as Reply, Remove and Read note carry a 44 px hit area; no control is smaller than 24 px, which is the size the boards were checked against.
- Titles, addresses and file names wrap or shorten inside their column; a shortened value is available whole to assistive technology and to copy.
- **Headings** (decided by Darlington, 20 November 2026; the rule and the outline of each Notes page are in spec 03, section 2.2.1). The note's title is the page's `h1`, in `title-xl` at every width: 28 px at 375 px like every other page's title (drawn so since revision 1693: `Mobile / title-xl`, 28 / 36, on every 375 px board of Note, Write a note and Edit note, the language boards included; they drew 24 px until then). Attachments, Links, Tags, Who can read this, Manage this note and Responses are `h2`. On the Notes tab the DRep's name is the `h1`, Notes is an `h2` that is not drawn, and each card's title is an `h3` that contains its link. Headings in user-written Markdown, in a note's text and in a response, start at `h4`. The levels are a ranking, counted per text (decided by Darlington, 20 November 2026): the shallowest level the writer uses in that text becomes `h4`, the next level used becomes `h5`, and everything deeper is `h6`, so `#` then `###` gives `h4` and `h5`. Each note text and each response is counted on its own. This is the one place a level may be skipped, and only inside user content.
- **Lists.** The notes are a list of articles, each labelled by its title. "Showing 10 of 12" is text, not only a position. Loading older notes announces how many were added and leaves focus on the first new one. In two columns the list is still one list in date order: the columns are layout only, and focus and reading order go row by row (section 5.4, rule 1).
- **Sharing badges** are words with an icon, never colour alone. A reaction's pressed state is `aria-pressed`, and its accessible name carries the kind and the count ("Like, 12").
- **Editor.** Every field has a visible label and its hint and error tied to it. The character counter is announced at intervals and at the limit, not on every key. Write and Preview are tabs. The sharing choice is a radio group whose options include their sentence. The error summary receives focus and links to each field. A locked form says why (Publishing…, Saving…).
- **Dialogs** follow spec 04, section 3: focus moves in, stays in, and returns to the control that opened it; Escape cancels except while a request is in flight.
- **Responses.** The box's hint is its description. A formatted response exposes its list as a list and its links with "opens in a new tab"; text shown as typed because it is outside the allowed set is read as plain text.
- **Status.** Note published, Changes saved, Note deleted, Draft restored and "Your response was not sent" are announced without moving focus; errors that block the task take focus.
- Author-written text is marked with its language when known, and is never passed through interface translation. Dates, numbers and times follow the active locale and the reader's preferences (spec 04, section 15).
- Six UI languages are drawn for the default state of the Notes tab, the note and the editor, at 1280 and 375 px, with one dark board each. Every other state and all seven dialogs are English only. All translations are unreviewed drafts.
- Keyboard order, focus, announcements, zoom and 320 px reflow are requirements here and cannot be executed in a design file.

### 12.1 At 1536 px: the note, the editor and the dialogs

Decided by Darlington on 19 November 2026: the large-desktop tier of 1536 px applies to every page (spec 03, section 2.4). The Notes tab is section 5.4. Checks for these boards are in section 16.

| Screen | What the width is for | Rule at 1536 px | Board |
| --- | --- | --- | --- |
| One note | **A second column for the conversation** | Left, 720 px at the margin: the note as at 1280 px, from its label and title to its attachments, links and tags. The text column does not widen. Right, 560 px at the right margin, starting level with the label: Who can read this, then Manage this note for the owner, then the reactions, "Responses (n)", the responses, Show more, and the reply box or Sign in to respond. A reader has the text and what people said about it side by side, and the page is about a third shorter | [`Note — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=61169a81-9351-52f4-a780-f9f536959758), [`Note: owner — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=1d667787-3722-5950-94bf-092a0a208564) |
| Write a note, Edit note | **The preview beside the text** | Left, 720 px: the form as at 1280 px, without the Write and Preview tabs; the toolbar stays above the text box. Right, 560 px: "Preview", the text as readers will see it, updated as the owner types, its caption, then Before you publish (Before you save when editing). With nothing written the pane says "Nothing to preview yet. What you write appears here as readers will see it." | [`Write a note — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=c8034424-1067-5c87-9fcb-1be1617dd136) (empty), [`Write a note: draft — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=6aa4df45-4595-5fb2-be4f-b0ea3c8cc678) (with text) |
| Dialogs | Nothing | 520 px, centred (spec 04, section 3.1). All seven | [`Note: delete — 1536 — light`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b&board-id=9518b9d1-97a1-57bb-a459-575c5a3fc613) |

Rules:

1. **Source order.** On a note: the note, then Who can read this and Manage, then reactions, responses and the reply box, which is the order of the narrow layout (section 12, first item). In the editor: the form, then the preview, then Before you publish. Tab order goes down the left column and then the right.
2. **The preview pane replaces the Preview tab from 1536 px.** Below it the tabs stay. It is the same renderer and the same sanitising as the tab (S13); it is labelled, is not editable, and is not announced on every keystroke: assistive technology reads it on demand.
3. A response's text column is 560 px less its indent, about 85 characters of 14 px text; a reply is indented as at 1280 px.
4. Long content: a long title wraps in the left column; a long response wraps in the right one. Neither column scrolls on its own; the page scrolls.

States, written and not drawn at 1536 px: signed in (the reply box at the foot of the right column, with its hint and Preview), delegators only, sending a response, response not sent (the alert in the right column), no responses yet, responses could not load (the panel in the right column; the note stays readable on the left), long content, just published and changes saved (the banner above the note, 720 px). A note only its author sees has no reactions or responses: the right column holds Who can read this, Manage this note and the sentence that says so. The pages that show no note (for delegators and signed out, for delegators and not a delegator, not available, loading, could not load) are one column at most 720 px wide, as at 1280 px. Editor: draft, problems to fix (the summary and the field errors in the left column), attaching a file, file not attached, publishing and saving (both panes locked), could not publish, draft restored, sharing more widely; signed out and no DRep profile are a single panel with no preview pane.

## 13. Decisions, standing defaults and what is still open

This section was written as "Assumptions awaiting Darlington": he was away, and nine decisions were taken at a default so that one review could settle everything. He reviewed and merged the document on 19 November 2026 and then answered three questions ("1. that's fine 2. ok 3. Lets select a page size, two columns on large desktop and yes, an only-you note can be a rationale"). Later the same day he answered the one point those answers had not covered, item 11: "Yes, markdown in responses". The numbering of the items is unchanged so that earlier references still hold.

### 13.1 Decided by Darlington, 19 November 2026

| # | Decision | Decided | Where it is written |
| --- | --- | --- | --- |
| 4 | Where does the owner land after publishing? | On the note, with the "Note published" banner ("that's fine"). This departs from today's behaviour and from the brief's journey line ("saved, redirected to edit"), which described the code rather than a decision | Section 7.3 item 2, section 6.5, criterion 9 |
| 7 | Who may remove a response, and is there a report or moderation route? | A reader removes their own response. The DRep removing others' responses, reporting, and any moderation queue are **deferred and out of scope** ("ok"). The ticket's "existing moderation/correction route" does not exist in the source (S10), and this document does not draw one | Section 1, section 6.3, criterion 7 |
| 10 | Page size of the Notes tab | **Ten** ("Lets select a page size"; the number was left to this document). Ten is the timeline's minimum per load in today's code (`minItems = 10`), which is how a DRep's notes are listed today (the standalone feed takes 20); it is even, so a page fills five rows of two with no gap at 1536 px; and it sits between the five of the Votes tab, whose cards are much taller, and the 24 of the directory, whose rows are much shorter. Paging stays in the URL | Section 3, section 5.1 item 3, section 14 item 3, criterion 17 |
| 11 | Markdown in responses | **Yes** ("Yes, markdown in responses"). Responses keep Markdown, as the existing box allows. What he decided is that they have it. The set of elements (paragraphs, strong and emphasis, links, lists of one level; no headings, images, raw HTML or embedded content), the sanitising and link rules, the hint and Preview in the box, and the proposed limit of 2,000 characters, which is marked "(check)", are this document's and were open to his correction until 21 November 2026; they stand as section 6.3 states them (section 13.5, row 5). **Superseded on 20 November 2026** (line added 21 November 2026): "lets remove the character limit". The 2,000-character proposal is withdrawn and is no longer a check; a response has no user-facing limit, and the server holds a technical ceiling of 50,000 characters (section 13.4, items 15 and 16; section 6.3 rule 6). The text before this line is kept as written, apart from the tense of "were open to his correction", changed on 21 November 2026. Nothing in this entry is open any longer: what he did not decide himself was decided on 21 November 2026 by Q under his delegation (section 13.5, row 5) | Section 6.3 "Formatting in a response", section 6.1, S13, section 14 item 12, criterion 19 |
| 12 | Using an only-you note as a rationale source | **Yes** ("an only-you note can be a rationale"). The note stays private; the rationale text becomes public and on chain, behind the acknowledgement already used for delegators-only notes | Sections 5.3, 6.5 and 10; spec 07, sections 9 and 15; criterion 18 |
| 13 | Two columns on large desktop | **Yes**, read as the list on the Notes tab, from 1536 px; one column below, 1280 px included | Section 5.4, section 12, criterion 17 |
| 13a | The large-desktop width itself | **1536 px, for every page** ("1536px is godd", then "Yes, every page should get 1536"): page margin 48 px, content up to 1440 px, 12 columns, 24 px gutters. It was this document's proposal and stood under 13.3 until he confirmed it. A 1440 px laptop keeps the 1280 px layout. The tier is now part of the system: spec 03, section 2.4, with the layout of every screen at this width in specs 03 to 08 | Sections 5.4 and 12.1; spec 03, section 2.4 |
| 14 | The side column of the Notes tab | **About notes closed by default; the column kept in view while the list scrolls; three or four figures about the notes, with charts where they help** ("collapse the About Note section by default, make it a stick aside. Below it lets add metrics with charts where it makes sense about notes aggregate numbers, 3 or 4"). What he decided is those three things. Which four figures, the chart for each, that they count only what the reader may read, the 24 px offset and the rule for a window shorter than the column are this document's and were open to his correction. **Confirmed for now on 21 November 2026** ("This is fine for now"): notes by month, reactions by kind, responses and most used tags, as drawn, with the column holding at its last line in a short window. He may revisit them (section 13.4, item 40) | Section 5.5; section 14, item 13; criterion 20 |

### 13.2 Defaults that stand as merged

**Confirmed by Darlington, 21 November 2026:** asked to confirm all seven (the signed-out hint, the delegators-only link, drafts, hard delete, the widening warning, title uniqueness and the routes), "The defaults are good". All seven are his decisions (section 13.4, item 41), and none is a check any longer.

They were first recorded as standing defaults: he was shown them with the rest and merged the document without changing them. The build tickets also record an "ok" to each on 19 November 2026, two with an addition that this document already carries: the editor says that a draft is kept in this browser only (section 8, rule 3), and a delete always asks for confirmation (section 9). The right-hand column is kept as the record of what the other answer would have changed.

| # | Decision | Default taken, confirmed 21 November 2026 | If he had decided otherwise |
| --- | --- | --- | --- |
| 1 | Does a signed-out visitor learn that delegators-only notes may exist? | **Confirmed.** Yes, as drawn: a general sentence on every DRep's Notes tab, with no count and no titles, and Sign in | Remove the sentence and the Sign in action from About notes on the signed-out Notes boards of pages 15 and 17; section 5.1 item 5 and the first row of section 4 |
| 2 | What does a direct link to a delegators-only note show someone who may not read it? | **Confirmed.** As drawn: it confirms the note is for delegators, with the author, and shows no title or text | If existence must not be confirmed: both `Note: for delegators …` boards go, every such address answers `Note: not available`, and rule 7 of section 4 and the first two rows of section 6.4 are removed. Signing in from a shared link then has no prompt |
| 3 | What is a draft? | **Confirmed.** "Only me" is the private draft; unsent text is also kept on the device and restored; no separate draft on the server | A server-side draft needs a draft state on the note, a Save draft button, a Drafts filter, and a decision on whether Only me remains as a fourth meaning. Sections 7.1, 7.3 item 4 and 8, and the editor boards |
| 5 | What does Delete do? | **Confirmed.** A hard delete, with the note's responses, reactions and attachments. A rationale already made from it is untouched because it is on chain | A soft delete (hidden, restorable for a time) needs a restore path, a retention period and different dialog wording: section 9 and both delete boards |
| 6 | Widening a delegators-only note that has responses | **Confirmed.** Warning at the choice and a confirmation dialog, as drawn | If widening is not allowed once there are responses: the Everyone option is disabled with its reason and the dialog goes. If no confirmation is wanted: the dialog goes and the warning stays. Section 7.4 |
| 8 | How unique must a title be? | **Confirmed.** Unique among one DRep's notes, not across the site | Keeping global uniqueness: the error must explain that another DRep has used the title, which reveals other people's titles, including restricted ones. No uniqueness at all: the duplicate error goes from section 7.2 |
| 9 | Routes | **Confirmed.** Reading at `/dreps/[drepid]/notes` and `/dreps/[drepid]/notes/[noteid]`; writing stays at `/dreps/workflow/notes/new` and `/dreps/workflow/notes/[noteid]/update` | Moving the editor under the profile (`/dreps/[drepid]/notes/new`, `…/[noteid]/edit`) needs redirects from the two workflow routes: section 3 only. No board changes |

### 13.3 Still open

| # | Point | What the boards assume | What it needs |
| --- | --- | --- | --- |
| | Nothing | Item 13a, the large-desktop width, was decided on 19 November 2026 and moved to 13.1 | |

Where the ticket, the brief and the merged specs were checked against the standing defaults: none contradicts items 1 to 3, 5, 6, 8 or 9.

**When the findings of section 2.1 are fixed: decided, 21 November 2026.** Asked whether the findings wait for the 2.0 build or are fixed sooner, with a recommendation, Darlington answered: "Lets go with your recommendation." Findings that expose restricted notes are fixed on the live site ahead of 2.0, as hotfixes into `dev`, in confidential tickets (#393 to #397); the rest ship with 2.0 in the build tickets named in section 2.1. Which findings are in the first set is Q's decision under his delegation (section 13.5, row 4). Like section 2.1, this document gives the numbers and the requirement only; section 2.1 says what earlier revisions keep.

### 13.4 Decided by Darlington, 20 November 2026

These decisions were recorded on the build tickets on 19 and 20 November 2026 and are written into this document here. Where a row differs from item 11 of 13.1, from the response rules as first merged, or from section 16, which records what was checked at the time and is not rewritten, this section governs. The boards follow in a design pass.

| # | Decision | Decided | Where it is written |
| --- | --- | --- | --- |
| 15 | What Markdown a response allows | **The same as a note's text, headings and images included** ("confirm, lets include headings and images, lets remove the character limit"), and nested lists ("yes, allow nested list") | Section 6.3, the table and rules 1, 2, 4 and 11; criterion 19 |
| 16 | Length of a response and of a note's text | **No user-facing limit and no counter** for a response. A technical ceiling of **50,000 characters** for a response and for a note's text, and **256 KB** for a request body on the response and reaction routes ("ok, give it a sensible ceiling"; "Note body ceiling: the same 50,000 characters as responses") | Section 6.3 rule 6, section 7.1, section 14 item 12, criterion 19 |
| 17 | Images in notes and responses | **1694.io uploads only**, stored in RustFS in a private bucket and always served through the 1694.io API, which checks the reader ("yes from 1694.io, well our rustfs storage"; "serve files through our API, which checks the reader, and not from a public storage address"). An image address on any other host is shown as typed and not loaded | Section 6.1, section 6.3 rule 5, section 14 item 8 |
| 18 | Uploading an image from the response box | **Yes**, images only, 10 MB | Section 6.3 rule 13, section 14 item 8 |
| 19 | Heading levels in user Markdown | **Start at `h4`** ("in markdown yes, maybe starting at h4 so semantic html 1, 2, and 3 is reserved for the page"), in note bodies and responses. The levels are a ranking, counted per text: the shallowest level the author uses becomes `h4`, the next level used `h5`, everything deeper `h6`, so `#` then `###` gives `h4` and `h5`. The skip from the page's levels is allowed in user content only | Section 12; spec 03, section 2.2.1 |
| 20 | The button when the sharing is Only me | **Save for only me** | Section 7.3 item 4 |
| 21 | Unused uploads | **Kept 24 hours**, then removed | Section 8 rule 6, section 6.3 rule 13 |
| 22 | Editing a note | **Keeps a device draft**, as a new note does | Section 7.5 |
| 23 | Rate limits | **10 responses and 60 reactions per person per minute** | Section 6.3 rule 12, section 14 item 7 |
| 24 | Notifications about a deleted note | **Withdrawn** with the note | Section 9 |
| 25 | A slow publish | **Gives up after 30 seconds**, with a retry and the draft kept | Section 7.3 item 3 |
| 26 | The note's title at 375 px | **28 px**, like every other page's title | Section 12 |
| 27 | When two tags are the same | **When they match after trimming, collapsing runs of spaces and ignoring case.** The form saved first is the one shown | Section 7.1, section 14 item 5 |
| 28 | Old `/attachments/<name>` addresses after the move to RustFS | **Keep working**, by a redirect or by the API serving the same file, with the same reader check | Section 6.3 rule 5, section 14 item 8 |
| 29 | The budget proposal comment box | **Also gets Add an image.** Specified in [spec 09](09-budget-proposals.md), section 14 | Section 6.3 rule 13 |
| 30 | Whether one note or response can show another's image (decided **21 November 2026**, [!541, note 51948](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/merge_requests/541#note_51948)) | **No.** A text shows only the uploads tied to it; an upload is tied once, to its uploader's own text; the reader is checked against the note the upload is tied to; old `/attachments/<name>` addresses follow the same rule | Section 6.3 rules 5 and 13, section 14 item 8, criterion 19 |
| 31 | Upload quota (decided **21 November 2026**, asked "Upload quota: 20 uploads an hour and 100 MB of unused uploads per person.") | **20 uploads an hour and 100 MB of uploads not yet tied to a note, response or comment, per person** ("this is fine"). Counted by the session's stake key across the note editor, the response box and the budget proposal comment box; over either limit the upload is refused (429) with its own plain message, "You have reached the upload limit. Try again later." (decided the same day; before that it shared the message of the other limits) | Section 6.3 rule 12, section 14 item 8, criterion 21; spec 09, section 14.2 item 6 |
| 32 | Scope of the two Notes lists (decided **21 November 2026**) | **The Notes tab lists only that DRep's notes; the global Notes page lists notes from all DReps; both follow each note's visibility** ("the profile restricts notes to that drep, where the global notes routes show all notes from all drep, following their visibility rules. Public always show, plus what the logged in user can see.") | Section 3.1, section 5, section 14 item 14, criterion 22 |
| 33 | The global Notes page (decided **21 November 2026**) | **A linked and designed page; its link is in the footer only** ("linked and design page, link goes in the footer only"). Route `/dreps/notes`; label "Notes" in the Explore column (this document's proposal, accepted: section 13.5, row 3). Design owed: [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) | Sections 1, 3 and 3.1; spec 03, section 4.2; criterion 22 |
| 34 | The draft status line (decided **21 November 2026**) | **Both lines end "They are lost if this browser's site data is cleared."** ("Yes, it should say that.") | Section 8 rule 3, criterion 10 |
| 35 | The message when the upload limit is reached (decided **21 November 2026**) | **Its own message: "You have reached the upload limit. Try again later."** | Section 6.3 rule 12, section 14 item 8, criterion 21 |
| 36 | The Notes tab before the Notes routes are built (decided **21 November 2026**) | **A "coming soon" state** ("the notes tab can have a coming soon") | Section 5.2, criterion 23 |
| 37 | The global Notes page: the sentence about what is not shown (decided **21 November 2026**; asked whether it is the same as the profile tab's for signed-out readers, and whether signed-in readers see "the DReps you delegate to") | **Yes** ("Correct"). Signed out: the tab's sentence, unchanged, "Some notes may be shared with delegators only. Sign in to see the ones shared with you." Signed in: "Notes shared with delegators only are shown and counted here only for the DReps you delegate to. They are marked." The phrase is his; the rest of the signed-in sentence is this document's wording | Section 3.1 rule 6, criterion 24 |
| 38 | The global Notes page: "Notes in numbers" (decided **21 November 2026**; asked whether it is not carried over) | **Not carried over** ("yes"). The page shows no figures about notes | Section 3.1 rule 7, criterion 24 |
| 39 | The global Notes page: owner controls (decided **21 November 2026**; asked whether they are left off these cards and stay on the owner's tab and the note's page) | **Not on these cards** ("Yes"). Edit, Use as vote rationale and Delete stay on the owner's Notes tab and on the note's page | Section 3.1 rule 8, sections 5.3 and 6.5, criterion 24 |
| 40 | The side-column figures as drawn (decided **21 November 2026**; asked whether notes by month, reactions by kind, responses and most used tags are confirmed as drawn, with the column holding at its last line in a short window) | **Confirmed for now** ("This is fine for now"). Built as section 5.5 specifies; he may revisit them | Section 5.5; section 13.1, item 14; criterion 20 |
| 41 | The seven standing defaults of section 13.2 (decided **21 November 2026**; asked to confirm all seven: the signed-out hint, the delegators-only link, drafts, hard delete, the widening warning, title uniqueness and the routes) | **All seven confirmed** ("The defaults are good") | Section 13.2 |
| 42 | An old upload with no recorded note or response (decided **21 November 2026**; asked whether such uploads are never shown as images, with the file kept and the count reported) | **Never shown as an image; the file is kept; the count is reported** ("yes"). He added: "There are no pictures in older notes", so the count on Preview confirms this and blocks nothing | Section 6.3 rule 5, criterion 25 |
| 43 | When the findings of section 2.1 are fixed (decided **21 November 2026**; asked whether they wait for the 2.0 build or are fixed sooner, with a recommendation) | **Findings that expose restricted notes are fixed on the live site ahead of 2.0, as hotfixes into `dev`, in confidential tickets; the rest ship with 2.0** ("Lets go with your recommendation.") | Sections 2.1, 13.3 and 13.5 |

Build tickets: [#340](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/340) to [#350](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/350), [#354](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/354), [#355](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/355) and [#365](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/365).

### 13.5 Decided by Q under Darlington's delegation, 21 November 2026

He wrote: "Please make all decisions going forward and close all loops on your own". These rows are Q's decisions under that delegation, not his words.

| # | Point | Decided | Where |
| --- | --- | --- | --- |
| 1 | The signed-in sentence on the global Notes page | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): accepted as written in section 3.1, rule 6 | Section 3.1, rule 6 |
| 2 | Paging on the global Notes page | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the same as the profile Notes tab, with no `?note=` parameter | Section 3.1, rule 9 |
| 3 | The footer link's label and column | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): "Notes", in the Explore column, as proposed | Section 3.1, rule 3; spec 03, section 4.2 |
| 4 | Which findings of section 2.1 are fixed ahead of 2.0 | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): the set fixed now includes the two borderline findings, on updating a note (S4) and on how text is shown (S13). The title-uniqueness finding (S9) stays with 2.0, because its fix needs a schema change. The stored-file hotfix (S11) is partial: the reader check stays with the 2.0 uploads ticket (#343). Hotfix tickets: #393 to #397 | Sections 2.1 and 13.3 |
| 5 | What section 13.1, row 11 left open to his correction for Markdown in a response and he did not later decide himself: the rules for how a response's text is shown, and Preview in the box | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): they stand as section 6.3 states them. The set of elements, the hint, the image rule and the removal of the character limit are his own later decisions and are recorded where section 6.3 and section 13.4 give them | Section 6.3; section 13.1, row 11 |
| 6 | What is done about the earlier description versions of merged merge requests that carried the detail of the findings of section 2.1 | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): earlier description versions of merged merge requests are left as they are, on the same basis as the git history; removing them needs a signed-in Owner browser session and would not remove the text from the repository history | Section 2.1 |
| 7 | The primary button of Edit note when sharing is Only me: section 7.4 gave "Save changes" and section 7.3, item 4 gave "Save for only me" | Decided 21 November 2026 by Q under Darlington's delegation ("Please make all decisions going forward and close all loops on your own"): Only me decides it on Edit note too, so the button reads "Save for only me"; with any other sharing it stays "Save changes". Drawn on `Edit note: only me` at revision 1693 | Sections 7.3 and 7.4 |

## 14. What the build needs from the API

None of it is built by this ticket. Each line is a consequence of sections 2.1 to 10.

| # | Needed | For |
| --- | --- | --- |
| 1 | The reader's identity, delegation and ownership taken from the session on every notes, responses, reactions, attachments and timeline route. No stake key accepted from the client for that purpose | Section 4; S1, S5, S6, S7 |
| 2 | One visibility rule shared by the list, the single note, the timeline, counts, responses, reactions, attachments and notifications | Section 4; S2, S3, S11 |
| 3 | A DRep's notes, newest first, **ten a page**, cursor-paged, with the total the reader may see, and for the owner the three counts by sharing and a filter. The interface's `?page=n` (section 3) is a count of pages loaded, not an offset the server trusts for visibility | Section 5 |
| 4 | One note by id, with distinct answers for readable, "for delegators" (carrying the author and nothing else) and not available | Section 6.4 |
| 5 | Create and update bound to the session's DRep; update and delete limited to the owner; only editable fields accepted; server-side validation; title unique per DRep; tags compared after trimming, collapsing runs of spaces and ignoring case, the first-saved form kept (decided 20 November 2026) | Section 7; S4, S5, S9, S12 |
| 6 | Delete a note with its responses, reactions, attachments and the images uploaded for its responses | Section 9; S8 |
| 7 | Responses with an id, their author from the session, one level of replies, paging, and removal by id by their author; at most 10 responses and 60 reactions per person per minute (decided 20 November 2026) | Section 6.3; S6 |
| 8 | A note's attachments uploaded by the owner only; an image for a response uploaded by a signed-in reader who may read the note (images only, 10 MB). Every upload is checked for size and for type by its content, not by its name or declared type, and is served with that type and `X-Content-Type-Options: nosniff`. Every upload is held in RustFS in a private bucket, served only through the 1694.io API after the reader is checked, tied to its note or response, and removed after 24 hours when unused (decided 20 November 2026). Each person, by the session's stake key, may upload at most 20 files an hour and hold at most 100 MB of uploads not yet tied to a note, a response or a comment, counted across the note editor, the response box and the budget proposal comment box; over either limit the upload is refused with status 429 and the upload-limit message of section 6.3 rule 12, and nothing is stored (decided 21 November 2026). An upload is tied once, to the note it was attached to or to the response it was uploaded for, only when the writer of that text is the uploader and the upload was made for that same note, and is never re-tied; the reader is checked against the note the upload is tied to, never against the page that asks for it; and the API returns, with each note and each response, the ids of the uploads tied to it, so that the renderer shows only those as images (decided 21 November 2026; section 6.3 rules 5 and 13). An address of the form `/attachments/<name>` from before the move to RustFS keeps working, by a redirect or by the API serving the same file, with the same reader check (decided 20 November 2026), and is shown as an image only in the text it belongs to | Sections 6.3, 7.1 and 8; S11 |
| 9 | A notification to delegators on first publication only, including when an only-me note is first shared | Section 7.4 |
| 10 | Protection against a note being created twice by a retried request | Section 7.3 |
| 11 | The owner's notes with title, date and sharing for the rationale dialogs, **only-you notes included**, to the owner's session only | Section 10; spec 07, section 12, item 7 |
| 12 | Response and note text stored as Markdown source and never returned as HTML that has not passed the allow-list sanitiser; a technical ceiling of 50,000 characters for a response and for a note's text, and of 256 KB for a request body on the response and reaction routes, with no product limit (decided 20 November 2026; the 2,000-character proposal is withdrawn); no image address fetched and no embedded content resolved by the server | Sections 6.1 and 6.3; S13 |
| 13 | Figures for one DRep's notes over the set this reader may see, by the same visibility rule as item 2: the total; the number published in each of the last six calendar months; reactions on those notes by kind; the number of responses, replies included, and of notes with at least one; the four most used tags with the number of notes for each. Part of the first page of the list or a route of its own | Section 5.5 |
| 14 | Notes from all DReps for the global Notes page, newest first, by the same visibility rule as item 2 applied to each note against its own DRep, each with its author, and with the total this reader may see (decided 21 November 2026). Page size and paging follow the design of [UI/UX 20](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/392) | Section 3.1 |

## 15. Acceptance criteria for implementation

1. Signed out, the Notes tab, the timeline, every count and every API answer contain only notes shared with everyone. Supplying a stake key in a request changes nothing.
2. A wallet that delegates to the DRep sees delegators-only notes, marked; one that does not, does not, and is told why. Stopping the delegation removes them on the next load.
3. An only-you note is returned to its owner alone. To anyone else, by any route, its address is indistinguishable from one that does not exist.
4. Paging the list, in either direction and to its end, never returns a note the first page would have withheld.
5. A delegators-only note opened by a reader who may not read it shows the author and the reason, and neither its title nor its text appears anywhere in the response, the page title or the link preview.
6. Only the profile's owner can create, edit or delete its notes, enforced by the server for a request made outside the interface.
7. A response and a reaction are recorded for the signed-in wallet whatever the request body says, and only on a note that wallet may read. A reader can remove their own response and nobody else's.
8. Title, text, sharing, tags and files are validated on the server with the same limits the form states. A title is refused only when the same DRep already uses it.
9. Publishing shows a named pending state, cannot create two notes, lands on the note with the Note published banner, and on failure keeps title, text, tags, links, files and the sharing choice.
10. Text typed and not published survives leaving the page, an ended session and a failed request, is restored for the same account only, and is discarded on request. The status line above the buttons of Write a note and of Edit note ends with "They are lost if this browser's site data is cleared." on every state, before anything is typed.
11. Changing a delegators-only note to everyone requires the confirmation; declining leaves the note and its sharing unchanged.
12. Deleting asks first, removes the note with its responses, reactions and files, and leaves a rationale made from it untouched.
13. The note and the rationale are told apart wherever a note is written or managed: not on chain, editable and deletable, against public and permanent.
14. Loading, empty, failed and not-available are distinct on the tab and on the note; a failure of notes or of responses leaves the rest of the page usable.
15. Desktop and mobile, light and dark, six languages for the interface, keyboard-only and screen-reader checks are run on the built pages. Design renders and a simulated prototype are not evidence of them.
16. Authorisation tests are run against the built API for criteria 1 to 7. The prototype and this document's code reading are not evidence of them.
17. The Notes tab loads ten notes at first and ten more with each Show older notes; `?page=n` restores the same list on reload, Back and a shared link. From 1536 px the cards are in two columns filled row by row, the two cards of a row are the same height with their bottom lines aligned, and Tab and a screen reader meet the notes in date order. Below 1536 px there is one column.
18. The owner can use any of their notes as a rationale source, an only-you note included. From a note that is not shared with everyone, Publish is disabled until the acknowledgement is ticked. After publishing from an only-you note, the note is still only-you, no request has changed it, its address is still unavailable to everyone else, and the rationale text is readable by a signed-out visitor.
19. A response written with bold, italics, a link, a nested list, a heading and an uploaded image is shown with them: its headings are `h4` to `h6` and never `h1` to `h3`, and its image is loaded from the 1694.io API only. A response that contains raw HTML, a script, a frame, a `javascript:` link or an image address on another host shows those as the characters typed: nothing runs, no request goes to another host, and no element outside the allow-list of section 6.3 is in the page. A text shows only its own uploads (section 6.3 rule 5): a response on a note shared with everyone that contains the address of a delegators-only note's attachment shows that address as text; the API answers that file as missing to a reader who is not a delegator; and sending and then deleting that response leaves the attachment in place, still tied to its own note. The same holds for a note's text, for text sent to the API directly and for text stored before the build. Its links are `https://` only, open in a new tab with ↗ and carry `rel="noopener noreferrer nofollow ugc"`. The box shows no character limit and no counter; a response of 50,000 characters is accepted, and the server refuses one over 50,000 characters, or a request body over 256 KB, with a plain message. The box shows the hint, and Preview shows exactly what Send then publishes. Tested on the built API and pages; design renders are not evidence of it.
20. About notes is closed when the Notes tab opens, and opens and closes from the keyboard with its state announced. From 1024 px the side column stays in view while the list scrolls, never covers the footer, and in a window shorter than the column every part of it can still be reached by scrolling. Notes in numbers shows its four figures counted over exactly the notes that reader may read: signed out, a delegator and the owner of the profile on the boards see 12, 14 and 15, and supplying a stake key changes no figure. Every bar and column has its number as text. With the owner's chips hiding some or all readable notes, the figures stay unchanged and visible, while the list shows the filtered result. Test a one-note list and a tall column, opening About notes while scrolled, resizing and zooming: its last line remains reachable and the footer is never covered. For three readable notes with 0, 1 and 2 responses (one a reply), show 2 of 3 and an average of 1.0; remove responses and verify both figures update. Test a UTC month boundary, an edited old note, a repeated tag, no tags, all-zero reactions and deletion of the last readable note.
21. One person's 21st upload within an hour is refused, and so is an upload that would take that person's uploads not yet tied to a note, a response or a comment over 100 MB: each answers 429 with "You have reached the upload limit. Try again later." (section 6.3 rule 12), not the message of the response and reaction limits, stores nothing and leaves the text in the box. The count is per stake key and is shared by the note editor, the response box and the budget proposal comment box; an upload that has been tied, or removed after 24 hours, no longer counts towards the 100 MB. A request made outside the interface gets the same answer.
22. The Notes tab of DRep A lists A's notes and none of DRep B's. The global Notes page lists notes from both. With A and B each having a note shared with everyone, a delegators-only note and an only-you note: signed out, the global page shows the two shared with everyone and nothing else; a wallet that delegates to A also sees A's delegators-only note and nothing more of B's; A's owner sees A's three notes and B's public one. Every count on either list is over what that reader sees. The page is linked from the footer ("Notes", `/dreps/notes`) and from no header item, header menu or mobile-menu entry.
23. Before the Notes routes are built, the Notes tab opens the coming-soon state inside the profile frame on every DRep's profile: the badge, the heading and the sentence are shown, no request for notes is made, the tab shows no count, and the page carries `noindex`. Once the tab is built the state is gone and its strings are no longer used.
24. On the global Notes page, signed out, the sentence above the list is the Notes tab's signed-out sentence word for word, with Sign in; signed in, with and without a delegation, it is the signed-in sentence of section 3.1 rule 6, which says "the DReps you delegate to" and names no DRep. The page shows no Notes in numbers card and requests no figures. For every reader, the owner of the note included, a card on the page carries no Edit, Use as vote rationale or Delete; the same owner finds all three on their own Notes tab and on the note's page.
25. A file stored before the move to RustFS that records no note or response is shown as an image in no text and to no reader, its uploader included. The move deletes no such file. The number of such files on Preview is stated in the merge request that makes the move, zero included.

## 16. Evidence and open limitations

### Penpot source

| What | Where |
| --- | --- |
| File | `1694.io 2.0`, `567e025f-9099-812e-8008-f346ae1e37b3`, written and read back at revision **865** on 19 November 2026 (849 for the review answers, 865 for Markdown in responses). The file still read 865 after Penpot's validator had been run in the editor |
| Page `17 Notes` | [`e56525ae-f41f-5d22-a4da-5367b508198b`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b), 199 boards in 49 states: the 194 of revision 824 and five `Notes` boards at 1536 px |
| Page `15 Profiles` | `db24d758-99a3-5fdc-b6ad-82a139451c84`: five `Notes` boards in the profile frame replace the placeholder |
| Page `16 Activity and governance` | `f50c718d-933a-517e-8668-9d0c7e74a4a8`: the rationale dialogs of spec 07. `Rationale: choose a note` changed and `Rationale: review, note only you` added at revision 849 |
| Page `12 Prototype` | `6777a122-d2ec-582c-86e2-35ba65969e18`: `Notes`, `Note`, `Your notes`, `Write a note`, `Note published` |
| Board names | `<state> — <width> — <theme>`, with a language suffix on translated boards |
| Flows in View mode (page 17) | "Read a DRep's notes", "Write and publish a note", "Edit or delete a note", "Open a note that is for delegators" |

Board ids of the 1280 px light board of each state on page 17:

| Notes tab | Id | One note | Id |
| --- | --- | --- | --- |
| `Notes` | `9fde8694-51da-5766-9e47-803fa5a40b67` | `Note` | `fc781023-09d3-5783-91a9-a651a613cf67` |
| `Notes: delegator` | `c29a3421-62b8-5337-b00b-0bc6120c5167` | `Note: signed in` | `6c419ea6-9a3a-5479-a599-99b9ed44c3d5` |
| `Notes: signed in, not a delegator` | `031b8843-5a56-52d2-89f7-cbba4a58656a` | `Note: owner` | `d5f74385-a3ab-557d-9704-08933969d957` |
| `Notes: owner` | `772a7125-2250-5888-93a8-a7a6c6fc2cfb` | `Note: delegators only` | `847d2eec-b561-5c30-beca-720435e594c5` |
| `Notes: none yet` | `6b8b74ec-183f-5fb6-88aa-a69742b49783` | `Note: only you` | `a65bc718-ee5d-51b7-804b-72407047228d` |
| `Notes: owner, none yet` | `d2c0b74f-7147-5839-874d-9a67c8f1aee8` | `Note: for delegators, signed out` | `b8324c36-fcc1-5b0c-9f94-8f4b469d3a19` |
| `Notes: loading` | `eb1c31cb-a717-5f15-835e-3b6d65b5b13b` | `Note: for delegators, not a delegator` | `c1a0d1b8-0563-580e-89cf-f5d4215878db` |
| `Notes: loading older notes` | `1b57edbf-8f5a-5f2d-b1be-88ab6d22b77b` | `Note: not available` | `79ccdd35-717c-5094-b640-6ead1dfccbe3` |
| `Notes: could not load` | `217417db-b0dd-5439-aebb-c697b0b6de3d` | `Note: loading` | `4b0a0fc5-5422-5506-a08a-589bde098101` |
| `Notes: long content` | `0fbf9cb2-9ad9-5546-b41b-ebcfc2d5aec9` | `Note: could not load` | `2a946566-e3c0-5fbb-aa38-9bd7c95fd30d` |
| `Notes: owner, note deleted` | `4d2e74eb-2084-5399-9bb8-8c8a8923498b` | `Note: no responses yet` | `27c1d075-0fd5-54e8-b5d9-aef914f3b7c5` |
| | | `Note: responses could not load` | `06aeab57-7302-5deb-abf2-f8510adc0536` |
| | | `Note: sending a response` | `1fbe3cfa-1266-5681-8783-c89644617e81` |
| | | `Note: response not sent` | `e8532fcd-ba1e-5bbb-a1ec-3ed4c3d876e6` |
| | | `Note: long content` | `511ed849-2a62-51c7-97a0-4045277258e6` |
| | | `Note: just published` | `b5b4f074-e68f-54d7-bc39-2dbd1a479c4a` |
| | | `Note: changes saved` | `dfa06c02-c932-5ef6-818c-4978e4c9893c` |

| Editor | Id | Dialog | Id |
| --- | --- | --- | --- |
| `Write a note` | `f4804e65-97f0-599c-8cda-d4e540842c77` | `Note: add a link` | `8354787a-da7d-5f99-b2e8-5c9db43cd14b` |
| `Write a note: draft` | `05927d21-90dd-51ca-adb5-7f3fe2ddc95a` | `Note: leave without publishing` | `59888919-8844-5680-9dfb-76681be2bd03` |
| `Write a note: preview` | `001e13b4-2ddf-5c16-9e94-e9a74774f848` | `Note: delete` | `bc6435e5-80c8-53e3-aaaa-b95341e9f534` |
| `Write a note: problems to fix` | `efc83753-1bc1-5696-abfd-c3b6b3f206e7` | `Note: could not delete` | `42e0bd77-4500-5957-88dd-58aa4aefd2e6` |
| `Write a note: attaching a file` | `e97c33d0-5ccf-5e06-b02c-70bc8904b600` | `Note: session ended` | `21247019-f5a2-5dcf-9175-e60f11f27659` |
| `Write a note: file not attached` | `96e12249-57c5-5c08-81db-35c8d22e4285` | `Note: share with everyone` | `b9dfa7f9-82e8-5701-8ced-89759b401474` |
| `Write a note: publishing` | `4a6f2d70-f397-53bd-b690-5db934c206fc` | `Note: remove a response` | `dd21e60d-dcff-5aac-8dde-639e860a6c21` |
| `Write a note: could not publish` | `65b52484-b69b-5aca-9c4e-c2f1e08aebae` | | |
| `Write a note: draft restored` | `7cecf381-a24b-5aea-ba3b-4f243484d92a` | | |
| `Write a note: signed out` | `3abe2968-de89-508b-89db-f08cc1fcf838` | | |
| `Write a note: no DRep profile` | `fb9e0f63-0c18-5937-9ee1-57753cc2b930` | | |
| `Edit note` | `eec6325b-15df-504a-8259-9492753a6af5` | | |
| `Edit note: sharing more widely` | `8a25bcbf-e5e5-5bbd-ad44-f09548726491` | | |
| `Edit note: saving` | `c4ce6c60-396a-5634-b6e3-3f4c1f55809f` | | |

Coverage on page 17: every state at 1280 px light, 375 px light and 1280 px dark; `Notes`, `Notes: owner`, `Note`, `Note: signed in`, `Note: owner`, `Write a note: draft` and `Write a note: problems to fix` also at 768 px light and 375 px dark; the default of the Notes tab, the note and the editor in five more languages at 1280 and 375 px, with one dark board each.

Boards added or changed for Darlington's answers of 19 November 2026 (revision 849):

| Board | Id | What |
| --- | --- | --- |
| `Notes — 1536 — light` | `9a81f8c1-587c-5ee4-886f-6192f635f0eb` | New. Two columns, ten of twelve notes |
| `Notes — 1536 — dark` | `adb5db61-87d4-59e1-a8cb-7d8426093d8e` | New |
| `Notes: owner — 1536 — light` | `cad81295-038a-559f-95ff-b9d78e0c1cec` | New. Ten of fifteen; a delegators-only and an only-you card in one row show unequal heights |
| `Notes: loading — 1536 — light` | `d0a4194a-f2fc-5b0c-a908-a4d5bbe135c9` | New. Six placeholders in three rows |
| `Notes: long content — 1536 — light` | `52f5d254-a206-5fcb-9186-be386cc0af32` | New. A three-line title and six tags beside a short card |
| `Notes: About notes open — 1280 — light` | `523236ad-bf26-5f4d-a9b7-4cd71de1bb7d` | New at revision 951. The four lines of About notes, with Notes in numbers pushed down |
| `Notes: About notes open — 375 — light` | `e499592b-48e8-588b-96bb-63a2141ce488` | New at revision 951 |
| `Notes: About notes open — 1280 — dark` | `105c22fd-b54d-529d-92a2-bf29ea07bdea` | New at revision 951 |
| `Notes: scrolled, side column in view — 1280 — light` | `1a189291-d658-5a62-9997-beaa074326a2` | New at revision 951. A slice of the page part-way down the list: no header, no footer, the side column 24 px from the top |
| `Notes: scrolled, side column in view — 1536 — light` | `044a6375-93e9-5463-8f85-ffb41c4f206c` | New at revision 951. The same beside two columns of cards |
| `Notes: owner` (five boards), `Your notes` on page 12 | 1280 px light as before | The only-you card gains Use as vote rationale |
| `Note: only you` (three boards) | 1280 px light `a65bc718-ee5d-51b7-804b-72407047228d` | Manage this note gains Use as vote rationale and its sentence |
| `Rationale: choose a note` (three boards, page 16) | 1280 px light `2940fab5-ccb9-56c9-9455-993a64f2d4d3` | A fourth row, the only-you note |
| `Rationale: review, note only you` (three boards, page 16) | 1280 px light [`e8467a36-cf1b-522d-b296-2a7d6ec728e1`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=f50c718d-933a-517e-8668-9d0c7e74a4a8&board-id=e8467a36-cf1b-522d-b296-2a7d6ec728e1) | New |

The 1536 px boards are last on page 17. They carry no prototype links: no other screen is drawn at that width to link to.

### One correction made while writing this document (revision 811 to 824)

Reading the boards back for this document found a drawing error: the three `Note: delegators only` boards (1280 px light, 1280 px dark, 375 px light) were headed "Responses (3)", drew four, and ended in the link "Show -1 more responses". The generator subtracted a fixed four from the total. It now draws no more responses than the heading counts, counting replies, and no "Show more" link when all are shown.

- Before writing, the live file (revision 812) was compared with the verified read-back of revision 811 object by object with text layout data removed: 0 of 146,500 objects differed, and the page order was the same. 811 to 812 was the editor being opened, not an edit.
- The guarded writer then replaced 131 boards on page 17 and nothing else: the 3 corrected boards, and 128 boards below them on the canvas that moved up by 176 px with identical content (checked by comparing every object's position relative to its board, its size, name and text). No other page, component, colour or text style changed.
- The three boards lost their fourth response and with it the "Remove" link to the remove-a-response dialog, so page 17 now has 699 links where revision 811 had 702. That dialog is still reached from `Note: signed in` and the other signed-in states.
- Result: revision 824, written and read back; the read-back matches the build on every board; no broken component, shape or link reference.

### What changed for the review answers (revision 824 to 849)

- Before writing, the live file was read at revision 824 and compared with the verified read-back of 824 object by object with text layout data removed: 0 of 146,443 objects differed; pages, components, colours, text styles and flows were the same. Nobody had edited it by hand.
- The guarded writer changed five pages and nothing else. **Page 17:** 5 boards added; 11 changed in content (five `Notes: owner`, three `Notes: owner, note deleted`, three `Note: only you`); 172 moved on the canvas with identical content, because a changed board's height moves the rows below it (each compared relative to its board: type, name, position, size, text and fill of every object). **Page 16:** 3 boards added, 6 changed (`Rationale: choose a source`, `Rationale: choose a note`), 12 moved. **Page 12:** `Your notes`. **Page 00:** Read me. **Page 11 Library:** five variants added (Header and Footer at the wide width, light and dark); no component removed or changed.
- The sample only-you note is now titled "Draft: my position on the ledger audit" (it was "… on the committee update"), so that it reads as a plausible source for the vote the rationale boards show.
- Result: revision 849, written in 170 seconds and read back; the read-back matches the build on every board; no broken component, shape, main-instance or link reference.

### What changed for Markdown in responses (revision 849 to 865)

- Before writing, the live file was read at revision 849 and compared with the verified read-back of 849 object by object with text layout data removed: 0 of 148,324 objects differed; page order and names, components, colours, text styles and flows were the same. Nobody had edited it by hand.
- The guarded writer changed two pages and nothing else. **Page 17:** no board added or removed; 30 changed in content; 121 moved on the canvas with identical content, because the changed boards are taller (each compared relative to its own board: type, name, position, size, text, fill and number of links of every object); 48 untouched. **Page 12:** `Note` and `Note published`. No library component was added, removed or changed.
- **The formatted response.** On the five English `Note` boards (1280 px light and dark, 768 px light, 375 px light and dark) and on `Note` on page 12, the second response reads "I reached the opposite conclusion and **voted no.** Two reasons:", then a list of two points, then "The detail is in my own note ↗" as a link with an external-link hotspot. The language boards keep the plain response.
- **The response box.** On the 25 boards of page 17 that draw it (`Note: signed in`, `Note: owner`, `Note: delegators only`, `Note: sending a response`, `Note: response not sent`, `Note: just published`, `Note: changes saved`) and on `Note published` on page 12: the hint line under the box, and **Preview** beside Send response where the box holds text and nothing is being sent. The sample text in the box now carries Markdown marks (`**written reply**`) to show that the box holds source.
- Emphasis is drawn as strong only. The generator has no italic face, and a text run in the file is one object per style, placed from the font files.
- Result: revision 865, written in 218 seconds and read back; the read-back matches the build on every board; no broken component, shape, main-instance or link reference.

### Checks

The third column was run on revision 849 and the fourth on revision 865, both on 19 November 2026. The second column is what the document carried when it was merged.

| Check | As merged (revisions 811 and 824) | At revision 849 | At revision 865 |
| --- | --- | --- | --- |
| Boards exist as cited | 194 boards in 49 states on page 17 | 199 boards in 49 states on page 17 (116 at 1280 px, 71 at 375, 7 at 768, 5 at 1536); 170 boards on page 16; every id cited was read from the file | 199 boards in 49 states on page 17, unchanged in number and in id; 91 boards on page 12 |
| Write and read-back | 812 to 824 verified, 0 broken references | 824 to 849 verified, 0 broken references; 11,803 component copies, 2,261 links with a destination in the whole file | 849 to 865 verified, 0 broken references; 11,811 component copies, 2,261 links with a destination in the whole file |
| Containment, target size, overlap and contrast | Whole file at 811: 370,588 checks, none failed. Not repeated at 824 | **Whole file, on the file as read back: 375,317 checks, none failed** (containment 121,538; minimum size 121,538; non-overlap 54,761; contrast 77,480) | **Whole file, on the file as read back: 375,597 checks, none failed** (containment 121,642; minimum size 121,642; non-overlap 54,761; contrast 77,552) |
| Text fits its box, from the font files | Whole file at 811: 70,535 texts, none failed | **Whole file: 71,439 texts, none failed** | **Whole file: 71,511 texts, none failed** |
| Structure | At 811: 0 errors, 0 warnings over 146,500 objects; Penpot's validation: no errors. Not repeated at 824 | **Offline structural audit: 0 errors, 0 warnings over 148,324 objects in 18 pages. Penpot's own `debug.validate()` in the editor: no errors.** Its second routine, `debug.validate_schema()`, reports "invalid file data" with the value `nil`: in this Penpot version (2.19.2) the routine is handed no file at all, so it says nothing about this file either way. Earlier passes did not record that routine | **Offline structural audit: 0 errors, 0 warnings over 148,436 objects in 18 pages. `debug.validate()` in the editor: no errors.** `debug.validate_schema()` behaves as at 849 and says nothing about the file |
| Rendered by Penpot | All 194 boards at 811; 5 boards at 824 | **27 boards: every board added or changed in content** (the five at 1536 px, five `Notes: owner`, three `Notes: owner, note deleted`, three `Note: only you`, three `Rationale: choose a source`, three `Rationale: choose a note`, three `Rationale: review, note only you`, `Your notes`, Read me). 2,506 text blocks, none taller or wider than its box. The assistant looked at seven of them: the three light boards and the dark board of the Notes tab at 1536 px in part, the foot of `Notes: owner` at 1536 px, `Rationale: choose a note` and `Note: only you` at 1280 px light. The 184 boards that only moved were not rendered again | **32 boards: every board changed in content** (30 on page 17, 2 on page 12). 2,999 text blocks, none taller or wider than its box, the separately placed bold and link runs included. The assistant looked at three: the responses on `Note` at 375 px light and at 1280 px dark, and the response box on `Note: signed in` at 375 px light. The 121 boards that only moved were not rendered again |
| Prototype targets | 699 links and 39 external links on page 17 | 699 links and 39 external links on page 17 and 397 links on page 16, all resolving to a board on their own page; no link in the file points to another page; 4 flows on page 17 and 5 on page 16, each starting on an existing board | 699 links and 44 external links on page 17 (five more: the link in the formatted response), 697 links and 156 external links on page 12; all 2,261 links in the file resolve to a board on their own page; flows unchanged. **Preview** has a hotspot and no destination, because the preview is not drawn |
| Clicked in Penpot's viewer | 17 attempted at 811, 15 landed; not repeated at 824 | **6 clicked, 6 landed where the file says.** Five on page 16: `Rationale: choose a source` to `Rationale: choose a note`; the only-you row there to `Rationale: review, note only you`; its acknowledgement to `Rationale: review`; Back to `Rationale: choose a note`; Edit text at 375 px to the write step. One on page 17: the only-you card on `Notes: owner` to `Note: only you`. (This cell said three when the document was committed; the other three landed afterwards.) Six more in the list were not run: each click took about five minutes on that pass. No click was made on a 1536 px board; they have no links | **4 clicked, 4 landed where the file says**, at 1280 px light: on page 17 `Note: signed in`, Send response, to `Note: sending a response`; `Note`, back, to `Notes`; `Note: sending a response` to `Note: signed in`; on page 12 `Note`, back, to `Notes`. The link inside the formatted response was not clicked |
| Library | 170 components in 42 variant sets | 175 components in 42 variant sets, no broken reference | 175 components in 42 variant sets, no broken reference; unchanged |
| Source findings (section 2.1) | Read at `5f7bbef8` | Not re-read. `release/2.0.0` has since gained only the merge of this document | S13 read at the head of this branch, where `frontend/` and `backend/` are identical to `5f7bbef8`. S1 to S12 not re-read |

Evidence is kept in the conversation's Files: evidence for revision 811 `99fbe25e2035498eb64a36b3f75dd8df`; read-backs of revision 811 `3edade15823f416e953a2962ecaf9b78`, 824 `19b195bb66fd4f60a5c5296588061448` and 849 `09213682a9904f0a85d1c2fc95db1be8`; the 27 renders at 849 `3de00bcada934eec91444d04fd0d9e75`; generators, the build written as 849 and the audit reports: generators and working notes `63fb4fcf20434a66b50f4c6f5498a0f7`, build `37c54d94427c4f9daa9d44f119e83893`, audit reports `3e76da933402434b94e4471fa08b499d`. For revision 865: read-back `3e453ad33f934bc1841749337c6e95f3`, build `8232d296391f424db52d42744bae4226`, audit reports `0f502df84665401ba5f3e5802f02e4cb`, the 32 renders `f98b06d8f8e24a5c9be65f22d31ec3c9`, generators and working notes `768549cecfe24ba6926f8b76866a555d`.

### The 1536 px tier on every page (revision 865 to 880)

- Darlington decided the width and extended it to every page. Page 17 gained five boards (`Note`, `Note: owner`, `Write a note`, `Write a note: draft`, `Note: delete`, each at 1536 px light) and three of its five existing 1536 px boards (`Notes`, `Notes: owner`, `Notes: long content`) changed: they now carry prototype links to the 1536 px `Note`, `Note: owner`, `Write a note` and `Note: delete` boards. Page 15 gained `Notes` at 1536 px light and dark in the profile frame. No other board of pages 15 or 17 changed or moved. Page 17 has 204 boards.
- Checked on 19 November 2026 on the file as written and read back at revision **880**. Before writing, the live file read 865 and matched the verified read-back of 865 on every board (the guarded writer compares each live board with it and stops on a difference; none). The writer added 44 boards, changed 7 (the Read me, the Foundations grid board, both Shell boards, and three Notes tab boards at 1536 px that gained links) in content, moved none, cleared no page, and read the file back: it matches the build on every board, with no broken component, shape, main-instance or link reference (12,314 component copies, 2,374 links with a destination in the whole file). Whole file: containment, target size, overlap and contrast **394,227 checks, none failed** (contrast 80,937); text fit from the font files **74,618 texts, none failed**; offline structural audit 0 errors, 0 warnings over 154,858 objects; library 181 components in 42 variant sets, no broken reference (six added: the wide Header variants these boards use; none changed or removed). Penpot's own validation in the editor: `debug.validate()` returned no errors at revision 880. Opening the editor for it moved the counter to 881; a fresh read of 881 equals the read-back of 880 on all 154,858 objects once text layout data is removed, with the same pages, components, colours, text styles and flows. Rendered by Penpot's own renderer: **all 53 boards added or changed** (the 49 boards at 1536 px in the file, both Shell boards, the Foundations grid board, the Read me), 4,371 text blocks, none taller or wider than its box. The assistant looked at 12 of them closely and 21 at reduced size; the other 20 were seen only as local previews in a fallback font while drawing, or not by eye (the dark Shell board, the Read me). Prototype: 147 links on the 1536 px boards, every one to a board on its own page; 10 of them clicked in Penpot's viewer, 10 landed where the file says (three on page 15, two on page 16, five on page 17; two failed on a first run with a browser error before the click and landed when run again). The other 137 were checked by structure only. The 1536 px boards of pages 08, 09, 10, 13 and 14 carry no links: nothing they lead to is drawn at this width.
- Of this page's new boards, `Note` and `Write a note: draft` are among the twelve looked at closely.
- Not checked: no independent design review of any 1536 px board, and Darlington has not seen them; only the default state is drawn, in English (the state rules above are written, not drawn); no board between 1280 and 1536 px or above 1536 px; keyboard order across the new columns is a written requirement.
- Evidence is kept in the conversation's Files: generators and working notes `93df7ccfe0144dacad3f5daf8f423cb2`, the build written as 880 `f8f454ae6db946029b5da8aafd933c9f`, the read-back of 880 `d1d1c03d027b44fcafdce963893a9dd5`, the read of 881 `ac8e789082ee4e6bb1cd052a0b6ad2cd`, audit reports and the 53 renders `93bd830b65d841e39b10c2a7d7ae5c6c`.

### The side column of the Notes tab (revision 921 to 951)

- Darlington asked for About notes to be closed by default, for the side column to stay in view, and for three or four figures with charts under it (section 5.5). The generator draws the column once, so every Notes tab board that shows the list changed: 40 on page 17 (the boards for loading, none yet and could not load have no side column and only moved), the seven `Notes` boards on page 15, and `Notes` and `Your notes` on page 12. Page 17 gained five boards (table above) and has 209. On page 17 the heading row of About notes links to the open state of the same width and theme and back, where that board exists (24 links). At **revision 958** the prototype on page 12 gained `Notes: About notes open` (board `533f4430-93a5-51c5-b00b-823f58fb5cf3`, 1280 px light, last on the page): About notes on `Notes` opens it and the same row closes it, and its tabs, breadcrumb, Delegate and note links lead where those of `Notes` do (17 links). That write added one board and replaced one, read back verified with no broken reference (3,244 links in the file); the whole-file checks below were not repeated on it.
- Checked on 19 November 2026. Before writing, the live file read 921 and passed the guarded writer's comparison with the read-back of 921 on every board. The writer added 5 boards and replaced 220 on pages 12, 15 and 17 (most of page 17 only moved: the 375 px boards grew, so the rows under them shifted), added, changed or removed no component, and read the file back at **951**: it matches the build on every board, with no broken component, shape, main-instance or link reference (14,865 component copies, 3,227 links with a destination in the whole file).
- On the build that was written, whole file: containment, target size, overlap and contrast **482,803 checks, none failed** (contrast 100,920); text fit from the font files **93,472 texts, none failed**.
- Rendered by Penpot's own renderer at 951: **30 boards** (26 on page 17, among them the five new ones, the default at seven sizes and themes, the owner, a delegator, long content, and the default in five languages; two on page 15; two on page 12). The assistant looked at six of them: the side column on `Notes` at 1280 px light and at 375 px light, on `Notes — 1280 — light — ja`, on `Notes: long content` at 1280 px, on `Notes: About notes open` at 1280 px dark, and the whole of `Notes: scrolled, side column in view` at 1280 px. The measurement of each rendered text block against its box did not produce usable numbers on this run, so text fit rests on the font-file check above and on those six renders.
- Not checked: Penpot's own validation in the editor and the offline structural audit were not run on 951; no link was clicked in the viewer; no independent design review, and Darlington has not seen the boards. The figures-could-not-load case, the column in a window shorter than itself, and the owner's and other languages' wording of "Counts cover…" beyond the default boards are written, not drawn. The ten new interface strings are unreviewed drafts in the five other languages.


### The design pass of 21 November 2026 (revision 1469 to 1693)

Ticket [#367](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/367). File `1694.io 2.0`, id `567e025f-9099-812e-8008-f346ae1e37b3`, **revision 1693**, written on 21 November 2026 with the guarded writer and read back. Page `17 Notes` holds **255 boards in 58 families** (209 before): 46 added, none removed.

| Family | Boards | Sizes and themes | Id of the first board |
| --- | --- | --- | --- |
| `Note: adding an image` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `f87b9768-7c9a-572f-821f-34b9ba580d19` |
| `Note: image too large` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `a2493567-c612-5259-8fa7-1c9d6e23ded8` |
| `Note: image not an accepted type` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `1d1c6b8b-e4e1-5b4b-9dc9-f5c38c2290c7` |
| `Note: image not uploaded` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `7f045788-ab68-5e10-809a-5fc95991acad` |
| `Note: response with headings and an image` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `25f4703f-6dc5-5563-a04d-fd45feb0d2b2` |
| `Write a note: only me` | 7 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark, 1536 light | `5ccea0d3-ef0d-5104-8032-2660674d6875` |
| `Edit note: only me` | 6 | 1280 light, 768 light, 375 light, 1280 dark, 768 dark, 375 dark | `af31b898-0e24-5bf2-8093-daef91c5f6b8` |
| `Edit note` | 4 | 1280 light, 375 light, 1280 dark, and 375 dark, which is new: `a2339559-a377-5f47-b2db-421198174afd` | `eec6325b-15df-504a-8259-9492753a6af5` |

The id is that of the family's first board; every board's id is in the read-back of revision 1693.

- **One control for both boxes.** The response box here and the comment box of a budget proposal ([spec 09](09-budget-proposals.md), section 14.2) are drawn by one helper, so they carry the same Add an image, the same uploading state and the same three refusals (section 6.3, rule 13).
- **The hint** of section 6.3, rule 7 is on every board with a response box: 51 boards of page 17 and three of page 12, counted on the read-back. No board carries either earlier sentence.
- **Rendered Markdown.** `Note: response with headings and an image` shows a response with an `h4`, an `h5` and an `h6`, linked to `prose-h4`, `prose-h5` and `prose-h6`, an uploaded image and a list nested two deep. The image is a placeholder tile, on a layer named `image / uploaded`. The page's own "Responses (8)" heading is `title-md` (22 / 30), as spec 03, section 2.2.1 gives it (decided by Darlington, 22 November 2026: "Lets go with the spec"; redrawn at revision 1765 on every board of page `17 Notes` and the two note boards of page `12 Prototype` that show it, translated boards included). A writer's `h4`, in `prose-h4` at 18 / 26, is one size below it, and none of the writer's headings is larger.
- **Save for only me** is the primary button on `Write a note: only me` and on `Edit note: only me` (sections 7.3 and 7.4; section 13.5, row 7).
- **The draft status line** carries its last sentence on all 56 Write a note and Edit note boards that show the form (section 8, rule 3).
- **The title at 375 px** is 28 / 36, `Mobile / title-xl`, on every 375 px board of Note, Write a note and Edit note, the language boards included (section 12).
- **Also changed on this page by the same pass:** heading layers are named with their level, and the header, footer and mobile menu are those of [spec 03](03-design-system-and-shell.md), section 4.2 (spec 03, section 11.2).

**Checks.** The build as written passed the whole-file audits with no failure, and the writer verified the read-back against the build ([spec 03](03-design-system-and-shell.md), section 11.2). The checks on the read-back, Penpot's validator, the native renders and the two prototype clicks are in [spec 09](09-budget-proposals.md), section 19.4a: none failed, 1,221 of 1,221 new or changed boards rendered, and both clicks landed. The pass ended at revision 1736 after two further writes, which changed no board of this document (spec 09, section 19.2d). What is still not drawn is in the list below.

### Not checked, and open

- **No independent design review** of page 17. The assistant that drew the boards also checked them.
- **Translations are unreviewed drafts.** The earlier pass covered only defaults; #406 adds the scoped #367 Notes families on review pages 20–24, not every state.
- **No board at 320 px; no 200% zoom or reflow test.** Keyboard order, focus and announcements are written requirements.
- **No behaviour of any API was exercised**: not the notes routes, uploads, notifications or delegation lookups. Section 2.1 is a reading of the code. Nothing there was reproduced against a running service, and no attempt was made to read a restricted note on a deployed site.
- **When the findings of section 2.1 are fixed is decided** (21 November 2026; sections 13.3 and 13.5): the findings that expose restricted notes are fixed on the live site ahead of 2.0, as hotfixes into `dev`, in confidential tickets (#393 to #397); the rest ship with 2.0.
- **No independent review of the 1536 px boards or of the only-you review step.** The same assistant drew and checked them. Darlington has not seen them.
- **The 1536 px width is decided** (section 13.1, item 13a) and every screen now has its default state at it (section 12.1; specs 03 to 07). `Notes: none yet`, `Notes: could not load`, `Notes: loading older notes`, the delegator and non-delegator views and the six languages are not drawn at 1536 px; their behaviour is written in section 5.4. An odd number of cards is specified and not drawn.
- The boards at 1280, 768 and 375 px still show four to six notes and "Showing 4 of 12"; only the 1536 px boards show a page of ten.
- The two only-you entry points on page 17 (the card's link and the Manage button) have no prototype link: the rationale dialogs are on page 16 and Penpot's viewer does not follow a link to another page.
- Seven defaults stand as merged without a word from Darlington on each (section 13.2). **Confirmed on 21 November 2026** (line added that day): "The defaults are good" (section 13.2; section 13.4, item 41).
- **Markdown in responses: what Darlington decided is that responses have it.** The set of elements, the sanitising and link rules, the hint, Preview and the 2,000-character limit are this document's and he has not seen them. The limit is a "(check)". No independent review of the changed boards. **Superseded on 20 November 2026** (line added 21 November 2026): "lets remove the character limit". The 2,000-character limit is withdrawn and is no longer a check; the technical ceiling is 50,000 characters (section 13.4, items 15 and 16; section 6.3 rule 6). The text before this line is kept as written. Nothing in this entry is open any longer: what he did not decide himself was decided on 21 November 2026 by Q under his delegation (section 13.5, row 5).
- **#406 response preview drawn, revision 1933:** see [the #406 completion record](406-design-cleanup-completion.md). Still not drawn for Markdown in responses: a response over the limit, italics, a numbered list, text outside the allowed set shown as typed, and a formatted reply. The earlier pass drew the formatted response only on English defaults; #406 adds draft translations of the scoped rendered-Markdown family on pages 20–24, not all other response states.
- No renderer or sanitiser was run. S13 is a reading of the code; no markup was posted to any deployed site.
- Specified and not drawn: the states in the "Specified, not drawn" row of section 11.
- The mark tying a reply to its parent response is an 8 px stub on the boards; it should run the height of the reply. Cosmetic, left for the next write.
- Links at 768 px light and 375 px dark exist only between the states drawn at those sizes. `Send response` at 375 px dark has no link because the sending state is not drawn there.
- On page 15, "Write a note" on the owner profile boards has no link: the editor is on pages 12 and 17, and Penpot's viewer does not follow a link to another page.
- The delegation rule (rule 1 of section 4) was written from the design intent; how current the delegation record used by the server is was not traced.
- Build ticket [#335](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/335) was reworded on 19 November 2026 so that an only-you note is a rationale source. It no longer carries the "(check)" about the ticket that delivers the owner's notes list: it names #242 for that list (read 21 November 2026). No build tickets were filed with this document.
- **From the design pass of 21 November 2026 (revision 1693; the pass ended at 1736):** the image in a rendered response is a placeholder tile, not a picture; the response preview and saved-for-only-me banner were not drawn in that pass; #406 draws both at revision 1933 (see [the #406 completion record](406-design-cleanup-completion.md)); the image and rendered-Markdown boards, `Write a note: only me` and `Edit note: only me` are English only, and no translation of them is drawn (the translated boards of page `19 Budget proposals: languages` are budget boards); no translated board of this page shows a response box, so the hint and "Add an image" are drawn here in English only (searched on the read-back of 1736: none of the 33 translated boards of page 17 carries either), and the helper that draws the box writes both in English unless a board relabels them; no `h3` of the page is drawn on `Note: response with headings and an image`, so the writer's headings were compared with the page's smallest heading, "Responses (8)", and not with an `h3`; of this page's new or changed boards, Penpot's render of `Write a note: only me` at 375 px light was looked at by eye and the rest were rendered and measured ([spec 09](09-budget-proposals.md), section 19.4a); the added sentence of the draft status line is an unreviewed draft in the five other languages; no independent design review, and Darlington has not seen the boards of that pass. #406 has published 870 unreviewed language-draft boards (174 scoped #367 sources × five languages) at the existing source widths/themes on new review pages 20–24. Native rendering and changed-board text fit have passed after the revision-1933 footer correction; final whole-file checks and the native validator gate remain pending. These review boards intentionally have no prototype interactions; community language review remains open. See [the #406 completion record](406-design-cleanup-completion.md).

[f-tld]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/molecules/DrepTimelineDesktop.tsx#L155
[f-tlm]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/molecules/DrepTimelineMobile.tsx
[f-np]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/dreps/notes/NotesPage.tsx
[f-sn]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/dreps/notes/SingleNote.tsx
[f-sn-icons]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/dreps/notes/SingleNote.tsx#L204-216
[f-snr]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/dreps/notes/SingleNoteResponses.tsx
[f-rx]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/lib/reactions.ts
[f-cm]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/dreps/notes/Comment.tsx#L178
[f-prc]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/services/requests/postRemoveComment.ts
[f-nnf]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/organisms/NewNoteForm.tsx#L12-65
[f-nnpf]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/molecules/NewNotePostForm.tsx
[f-pvi]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/atoms/PostVisiblityInput.tsx
[f-mdf]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/molecules/MultipartDataForm.tsx#L62-69
[f-unf]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/organisms/UpdateNoteForm.tsx#L51-79
[f-up]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/app/%5Blocale%5D/dreps/workflow/notes/%5Bnoteid%5D/update/page.tsx#L22-36
[f-me]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/atoms/MarkdownEditor.tsx
[f-teo]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/components/molecules/TextEditOptions.tsx
[f-ugn]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/hooks/useGetNotesQuery.ts#L16-19
[f-gdt]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/frontend/src/services/requests/getDRepTimeline.ts#L16-17
[b-ne]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/entities/note.entity.ts
[b-ne-title]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/entities/note.entity.ts#L9-10
[b-dto]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/dto/createNoteDto.ts#L6-7
[b-ns-reg]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L74-97
[b-ns-409]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L100-106
[b-cs]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/comments/comments.service.ts
