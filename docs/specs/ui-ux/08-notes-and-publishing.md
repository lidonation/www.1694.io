# 08 — Notes, responses and publishing

Design specification for [#242](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/242). **Design only:** this document does not implement or validate the application.

| | |
| --- | --- |
| Target | Branch from and merge into **`release/2.0.0`** |
| Source inspected | `release/2.0.0` at `5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87`, read on 19 November 2026. Code links below are pinned to that commit |
| Dependencies | [01 — brief](01-redesign-brief.md), [03 — system and shell](03-design-system-and-shell.md), [04 — wallet, ownership and preferences](04-wallet-and-ownership.md), [06 — profiles](06-profiles-and-metadata.md), [07 — activity and governance](07-activity-and-governance.md) |
| Decisions | Darlington has **not yet reviewed** these boards. Nine open decisions were taken at the default described in section 13 so that the work could be reviewed in one pass; each can be overturned there. One instruction is already his: the visibility faults found in the source "should be fixed with the new tickets" (19 November 2026), so section 2.1 states them as build requirements |
| Design source | Penpot `1694.io 2.0`, read back at **revision 824**, page `17 Notes`, with five boards on `15 Profiles` and five on `12 Prototype`; references and evidence in section 16 |

Paths are relative to the repository root. Requirements are proposed build behaviour unless explicitly identified as existing. Names, counts, dates and note text on the boards are illustrations, not data.

## 1. Scope and boundaries

A reader can open a DRep's notes, read one comfortably at any length, and see who else may read it. A signed-in reader can react and respond. The DRep who owns the profile can write, share, edit and delete a note, and always knows whether it has been published and to whom.

- **#242 (this document):** the Notes tab of a DRep profile, the page for one note, reactions and responses, the note editor (write and edit), who can read what, drafts and interrupted work, delete, and the seven dialogs these need.
- **#240:** the profile frame, header and tab row the Notes tab sits in (spec 06). This document fills the tab that spec 06 approved and changes nothing else there.
- **#241:** the note as a timeline entry and the dialogs that turn a note into a vote rationale (spec 07, section 9). This document supplies the note model, the owner's list and the visibility rules those rely on (section 10).
- **#238:** signing in, ownership states, session end and the permission matrix (spec 04, sections 6 to 8). Reused, not redrawn, except for the wording of the session-ended dialog when a note is being written.
- **Not in this ticket** (brief, decision D5 and section 8): the standalone feed at `/dreps/notes` stays reachable by URL, unlinked and unchanged; no direct messages, recommendation feed, following or project updates; DRep-written text is not translated.
- **Deferred, and said so on purpose** (section 13, items 7 and 10): the DRep removing someone else's response, reporting a note or a response, and any moderation queue. The ticket asks for "the existing moderation/correction route … confirmed in the audit": the inspected source has none (section 2.1, S7), so none is drawn as if it existed.
- No application code, API or migration is changed by this ticket, and no build tickets are filed with it.

## 2. Current implementation: facts and gaps

Read in the source at the pinned commit. Nothing in this section was reproduced against a running service.

| Area | What the inspected source does | Design implication |
| --- | --- | --- |
| Where notes are read | As entries on the timeline ([`DrepTimelineDesktop.tsx`][f-tld], [`DrepTimelineMobile.tsx`][f-tlm]) and in the unlinked feed `/dreps/notes` ([`NotesPage.tsx`][f-np]), which loads 20 at a time in both scroll directions. Both render the whole note with its responses inline through [`SingleNote.tsx`][f-sn] | There is no page for one note and no Notes tab. Both are **new routes** (section 3). The feed stays as it is |
| Reactions | Four kinds: like, thumbs up, thumbs down, rocket ([`reactions.ts`][f-rx], [`SingleNote.tsx` L204–216][f-sn-icons]); a signed-out reader who reacts is shown the sign-in modal | Keep the four, in that order. Each is a toggle button with its count |
| Responses | [`Comment.tsx`][f-cm] nests replies with no depth limit, 20 px further in at each level; a response is written in the Markdown editor. [`postRemoveComment.ts`][f-prc] exists with the comment "may come in handy later" and no caller | Replies are drawn one level deep. A reader removing their own response is **new in the interface** |
| Writing | [`NewNoteForm.tsx`][f-nnf] and [`NewNotePostForm.tsx`][f-nnpf]: title (3 to 255 characters), tags, Markdown text (at least 10 characters) with Write and Preview, visibility. On success it shows a toast and goes to `/dreps/workflow/notes/{id}/update` | Keep the fields and limits. After publishing the owner lands on the note, not on the edit form (section 13, item 4) |
| Visibility choice | [`PostVisiblityInput.tsx`][f-pvi] offers `everyone`, `delegators`, `myself` | Keep the three values. Each choice says in a sentence who can read the note |
| Files and links | The editor toolbar uploads PNG, PDF, WebP and JPEG through `POST /attachments/add`, states a 10 MB limit, and inserts Markdown; a link is inserted as Markdown ([`MultipartDataForm.tsx`][f-mdf]). The script's type list also allows `image/svg` and omits GIF, while the file picker accepts `.gif` | Attachments and links are listed under the text as their own rows. One list of types, enforced on the server: PNG, JPG, GIF, WebP, PDF; no SVG |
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
| S1 | **The reader is whoever the query string says.** `GET /dreps/:voterId/activity` ([`drep.controller.ts` L83–124][b-dc-act]) and `GET /notes/all` ([`note.controller.ts` L21–42][b-nc-all]) take `stakeKey` and `stakeKeyBech32` from the query, look up that key's delegation, and use the result to decide which `delegators` and `myself` notes to return ([`note.repository.ts` L91–148][b-nr-drep], [L62–82][b-nr-feed]). Neither route has a guard. A stake address is public | The reader's identity comes **only from the authenticated session**. A stake key in a query string or body is never used to decide visibility. Signed out means the "everyone" set and nothing else |
| S2 | **Paging the feed drops the filter.** In `getNotesWithVisibility`, a cursor calls `.where(...)` a second time ([`note.repository.ts` L46–60][b-nr-where]), which replaces the `visibility = 'everyone'` condition set just above it. With `currentNoteCursor` set, every note at or below that id is returned whatever its visibility. The "after" branch uses `<=` as well | Visibility is one condition that every page of every list passes through, combined with the cursor by AND. Covered by a test that pages past a restricted note |
| S3 | **One note by id has no check.** `GET /notes/:id/single` ([`note.controller.ts` L43–46][b-nc-single], [`note.service.ts` L56–72][b-ns-single]) returns any note with its reactions and responses. Ids are sequential integers | The single-note read applies the matrix of section 4 and answers as section 6.4 describes. The same check guards a note's responses, reactions and attachments |
| S4 | **Anyone signed in can change any note.** `POST /notes/:id/update` requires a session but never compares it with the note ([`note.controller.ts` L54–58][b-nc-upd], [`note.service.ts` L110–129][b-ns-upd]); it copies every key of the request body onto the stored note, including `drep` | Update and delete require the session to own the DRep profile the note belongs to, checked on the server at the time of the request. Only the editable fields are accepted |
| S5 | **A note can be created in someone else's name.** `POST /notes/new` requires a session, then takes `stake_addr` and `drep` from the body ([`note.service.ts` L74–97][b-ns-reg]). The author it looks up is checked for existence and then not stored | The DRep and the author are derived from the session. The author is stored |
| S6 | **Responses are open.** `POST /comments/:parentId/:parentEntity/add` and `…/remove` have no guard and take `voter` from the body ([`comments.controller.ts` L15–47][b-cc]); remove deletes the response matching the given text and voter ([`comments.service.ts` L56–72][b-cs-rm]). `GET /comments/:parentId/:parentEntity` returns responses to any note | Adding needs a session and the right to read the note; the author is the session's. Removing is by response id and only by its author (section 13, item 7). Reading follows the note's visibility |
| S7 | **Reactions trust the body.** `POST /reactions/add` and `/remove` require a session but take `voter` from the body ([`reactions.controller.ts`][b-rc]) | The reacting identity is the session's, and the reader must be allowed to read the note |
| S8 | **No delete.** No controller in `backend/src` exposes a route that removes a note | A delete route, owner only, as section 9 |
| S9 | **Titles are unique across the whole site.** `title` is a unique column ([`note.entity.ts` L9–10][b-ne-title]); a duplicate is answered with 409 "Duplicate Note found" ([`note.service.ts` L100–106][b-ns-409]). Two DReps cannot both publish "Why I voted yes" | Unique per DRep, not globally (section 13, item 8). Needs a migration |
| S10 | **No moderation route.** No endpoint or screen reports, hides or reviews a note or a response | Not built by this work. The spec does not draw one (section 13, item 7) |
| S11 | **Attachments are open.** `POST /attachments/add` has no guard, and `GET /attachments/:attachmentName` serves any file by name ([`attachment.controller.ts` L21–59][b-ac]) | Uploading needs the owner's session. A file attached to a restricted note is served only to a reader who may read that note. Type and size are checked on the server |
| S12 | **The tag field has two names.** The DTO declares `note_tag` ([`createNoteDto.ts`][b-dto]); the forms send `tag`, which is the entity's column name. No `ValidationPipe` was found in `backend/src`, so the DTO's rules are not applied to the request | One name. Title length, text length, visibility value and tag shape are validated on the server as well as in the form |

S1 to S7 and S11 are access-control faults in what is deployed today, not only gaps against this design. They are written here so the build tickets carry them; whether any needs fixing ahead of the 2.0 build is Darlington's call (section 16, open limitations).

## 3. Route mapping and navigation

Routes are shown without their locale prefix. The locale and the site's network are preserved in every internal link. Segment names follow the repository (`[drepid]`, `[noteid]`).

| Route | Use | Status |
| --- | --- | --- |
| `/dreps/[drepid]/notes` | Notes tab of a DRep profile | **New.** Named by spec 06, section 3 |
| `/dreps/[drepid]/notes/[noteid]` | One note, with its responses | **New** (section 13, item 9) |
| `/dreps/workflow/notes/new` | Write a note | Kept |
| `/dreps/workflow/notes/[noteid]/update` | Edit a note | Kept |
| `/dreps/[drepid]/timeline?category=n` | Notes among the DRep's activity (spec 07) | Kept. "Read note" on an entry opens the note's page |
| `/dreps/notes` | Standalone feed | Kept, unlinked, not redesigned (brief, D5) |

- Profile tabs stay **Profile · Timeline · Votes · Delegators · Notes** (spec 06). Notes is a link with `aria-current`; below 768 px it is an entry of the "Section" select.
- The note's page shows breadcrumbs from 768 px (Home › DReps › the DRep › Notes › the title, shortened) and a single **All notes** back link below that width. Back in the browser returns to the list at the position it was left, with the notes already loaded still loaded.
- The list keeps what it has loaded in the URL only as far as the build needs to restore it on Back; a shared link to the Notes tab opens the newest notes.
- The owner's filter on the Notes tab (section 5.3) is in the URL so that a filtered list survives reload and Back. The parameter name is for the build to settle.
- A note's address never contains its title. It is the same address for every reader; what it shows depends on who is reading (section 6.4).
- The editor routes are reached only from **Write a note** and **Edit**. Opening one directly without the right to use it shows the states of section 7.6, never an empty form that fails on submit.
- Dialogs (add a link, leave, delete, share with everyone, remove a response, session ended) are dialogs over the page they were opened from, not routes.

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

### 5.1 What a reader sees

1. **Source line.** "Notes are written by this DRep on 1694.io. They are not on chain." It is the first thing under the tab row.
2. **Note cards, newest first.** Each card: the date, and "Edited" with its date when the note was changed; the title as a link; the first lines of the text; "Files: n · Links: n" when there are any; tags; the four reaction counts; the number of responses; **Read note**. A card for a restricted note carries its badge (**Delegators only**, **Only you**) beside the date.
3. **Count and loading.** "Showing 4 of 12" and **Show older notes**. Loading older notes keeps the list and the button's place, and says "Loading older notes…". The boards show four to six notes for space; the build loads ten at a time, the timeline's existing minimum, unless Darlington sets another number.
4. **About notes** (side card from 1024 px, below the list otherwise): the count; Written by: the DRep, on 1694.io; On chain: No, a note can be edited or deleted; Sharing: each note is for everyone or for delegators only; Language: shown as written, not translated.
5. **What the reader is not shown.** One sentence in that card, by reader:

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

### 5.3 The owner

Boards `Notes: owner`, `Notes: owner, none yet`, `Notes: owner, note deleted`.

- The ownership band of spec 04 sits above the tabs: "You manage this profile. Changes to profile details end in a transaction. Notes do not." with **Edit profile** and **Write a note**. Write a note is repeated beside the count.
- **Show:** three toggle chips with counts, "Everyone · 12", "Delegators only · 2", "Only you · 1", all on by default. Under them: "You see every note you have written. Other people see a note only if its sharing allows it: everyone, or wallets that delegate to you."
- Every card has **Edit** and **Delete**. An only-you card says "Only you can see this note, so nobody can respond to it." in place of reactions and responses.
- None yet: "You have not written a note yet", what a note is for, that it is not on chain and can be edited or deleted, and Write a note.
- After a delete the list returns with "Note deleted. “*title*” has been removed. Nobody can open it any more." and the counts already reduced.

## 6. One note

Boards `Note …` on page 17.

### 6.1 Reading

In order: the line "Note · written by the DRep, not on chain"; the title; the date and "Edited" date; the author row (avatar, name, DRep ID shortened, **View profile**); the text; **Attachments**; **Links**; **Tags**; reactions; responses.

- The text is the author's Markdown, rendered: headings, paragraphs, lists, emphasis, links. It is shown in the language it was written in. Markup that could run script is never rendered; links written by the author open in a new tab and are marked ↗.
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
- The existing editor lets a response be written in Markdown. The boards draw a plain text box; whether responses keep Markdown is for the build ticket to state, and if they do the same rendering rules as section 6.1 apply.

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
- **Manage this note**: **Edit note**; **Use as vote rationale** with "A rationale is public and permanent. The note itself stays as it is." (section 10); and **Delete note**, set apart below a rule. Below 1024 px Edit note and Delete note are also links under the author row.
- An only-you note has no reactions or responses and says why: "Only you can see this note, so there are no reactions or responses. Share it with everyone or with delegators to publish it." Its Manage card offers Edit note and Delete note, with "Share it with everyone or with delegators when it is ready." in place of the rationale button.
- **Note published** (success banner): "It is shared with everyone and is on your Timeline and Notes tab. Your delegators have been notified." The second and third sentences follow the sharing chosen.
- **Changes saved**: "Readers see the new text straight away. The note is marked as edited, with today's date."

## 7. Writing and editing

Boards `Write a note …` and `Edit note …` on page 17. One page, one column of fields, one primary button. Nothing here is a transaction: the side card **Before you publish** says "Not on chain: 1694.io stores the note. No transaction and no fee", "Can be changed: edit or delete it at any time", "Responses: signed-in readers can react and respond", "Vote rationale: a rationale is public and permanent. A note can be turned into one later".

### 7.1 Fields

| Field | Rule | Shown with |
| --- | --- | --- |
| Title | Required, 3 to 255 characters (existing limits). Unique among this DRep's notes (section 13, item 8) | A counter, "47 / 255"; "3 to 255 characters." |
| Note | Required, at least 10 characters (existing). Markdown. **Write** and **Preview** tabs; Preview says "This is how readers will see the text. Attachments and links are listed under it." | "Markdown is supported. At least 10 characters. The note is shown in the language you write it in." |
| Attachments | Optional. **Attach a file**: PNG, JPG, GIF, WebP or PDF, up to 10 MB each. **Add a link**: text and an address that starts with `https://` | Each as a row with its name, type and size or host, and Remove |
| Tags | Optional. Typed and added with Enter; removed with ×, or Backspace in an empty box | "Type a tag and press Enter" |
| Who can read this note | Required, one of three, as radio rows with a sentence each (below) | — |

| Choice | Sentence |
| --- | --- |
| Everyone | "Anyone, signed in or not. It appears on your Timeline and Notes tab." |
| Delegators only | "Wallets that delegate to you when they open it, after signing in. Nobody else sees its title or text." |
| Only me | "A private draft. Nobody else can open it, and your delegators are not notified." |

Under the choice: "Your delegators are notified when a note is published for everyone or for delegators only." The existing radio group pre-selects nothing; the boards show Everyone selected on a new note. The build starts on Everyone and never changes a choice the writer has made.

The list of file types is one list, used by the picker, the message and the server (S11). The existing script accepts SVG and omits GIF; SVG is not accepted because it can carry script.

### 7.2 Problems to fix

Board `Write a note: problems to fix`. Checking happens when Publish is pressed, and on a field once it has been left with an error.

- A summary at the top, focused and announced: "Three things to fix before you can publish", listing each with a link to its field.
- At the field: "You already have a note with this title. Change it so readers can tell the two apart."; "Write at least 10 characters. You have written 4."; "“scan-of-minutes.pdf” was not attached. The file is 14.2 MB. The limit is 10 MB."
- A file of the wrong kind (`Write a note: file not attached`): "“call-recording.mov” was not attached. This kind of file is not accepted. Attach a PNG, JPG, GIF, WebP or PDF." The rest of the form is untouched.
- An upload in progress (`Write a note: attaching a file`) shows its percentage and a way to cancel it. Publish waits for it or says that it is waiting; it never publishes a note with a file missing silently.
- A title that is taken is known only when the server answers. That answer returns the writer to the form with the same summary and nothing lost.

### 7.3 Publishing

1. **Publish note** (`Write a note: publishing`): the form is locked, the button reads "Publishing…", and a line says "Publishing your note…". A second press does nothing; a note is never created twice.
2. **Published**: the owner lands on the note's page with the Note published banner (section 6.5). This replaces today's move to the edit form (section 13, item 4). The device draft is cleared only now.
3. **Could not publish** (`Write a note: could not publish`): "We could not publish your note. Nothing was lost: your text, attachments and sharing choice are still here. The notes service did not respond." with Try again. A slow answer stays in Publishing; it becomes a failure only on an error or a stated time limit, and then says the note may or may not have been published and offers to check, so that a retry cannot create a duplicate.
4. Publishing with **Only me** saves the note for the owner alone. The button still reads Publish note on the boards; the success banner then says it is visible only to you and not on the Timeline. A clearer button label for this case ("Save for only me") is a copy question for review.

### 7.4 Editing

Boards `Edit note`, `Edit note: saving`, `Edit note: sharing more widely`, dialog `Note: share with everyone`.

- The page states what exists: "Published on 7 July 2026 and last edited on 9 July 2026. Shared with delegators only." The fields hold the note as stored. The primary button is **Save changes**; **Cancel** returns to the note; **Delete note** is a separate, quiet control.
- "Delegators are not notified again when you edit a note." The note shows "Edited" and the date to every reader afterwards.
- **Sharing more widely.** Changing a delegators-only note to Everyone shows a warning at the choice: "This note will become readable by everyone. It was shared with delegators only. After you save, anyone can read it and its 3 responses, signed in or not, and it appears on your public Timeline." Save changes then opens **Share this note with everyone?**, which names the note and adds "People who responded wrote for delegators only." **Share with everyone** saves; **Keep delegators only** returns to the form with the choice put back (section 13, item 6).
- **First publication of an only-me note.** Changing Only me to Everyone or Delegators only is the note's publication: it is confirmed by the Note published banner, the note joins the Timeline, and delegators are notified once. The existing update route notifies nobody, so this is a build requirement.
- **Sharing more narrowly** (Everyone to Delegators only or Only me) needs no confirmation. The note leaves the lists of readers who may no longer see it; links they hold answer as section 6.4. The form says that copies people have already read or been sent cannot be recalled. This sentence is specified here and not drawn.
- Saving (`Edit note: saving`): "Saving your changes… This can take a few seconds. Keep this page open; you will be taken to the note when it is done." A failed save keeps the form and says so in the words of section 7.3.
- If the note was changed or deleted elsewhere while the form was open, saving does not overwrite silently: the owner is told and offered the current version. Specified, not drawn; it needs a version or timestamp check.

### 7.5 Leaving

Dialog `Note: leave without publishing`: "Leave without publishing? Your note has not been published. We keep what you wrote on this device, so you can carry on later from Write a note." **Keep writing** (primary) and **Leave**. It is asked on Cancel, on any in-site link and on closing the tab when the form differs from what was last published or restored. On Edit the wording is about unsaved changes to a published note, and leaving discards them unless the build also keeps an edit draft.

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
2. It is restored when the editor opens (`Write a note: draft restored`): "Draft restored. We kept what you wrote on this device on 7 July 2026 at 14:02 UTC. It has not been published, and nobody else can see it." with **Discard this draft**. The time follows the reader's preferences (spec 04, section 15).
3. It is on this browser only, is not a backup, and is lost if site data is cleared. The Leave dialog's promise ("so you can carry on later") is made only when the write succeeded; if storage is refused or full the dialog says the text will be lost and offers to copy it.
4. It is cleared on publish, on a successful save, and on Discard. Never on a failure.
5. **Session ended** (dialog `Note: session ended`): "Your session has ended. You were signed out after two weeks, or your wallet changed account. Your note has not been published. Your text is kept on this device. Sign in again with the same wallet and it will be here, with its sharing choice. Attachments that had not finished uploading need to be added again." Sign in again, Close. Signing in returns to the editor with the draft restored.
6. Files are uploaded before the note exists. A file uploaded for a note that is never published must not stay reachable: the build removes uploads that no note refers to after a stated time, and serves none of them to anyone but the uploader meanwhile.
7. The draft holds no token, signature or key.

## 9. Delete

Dialogs `Note: delete` and `Note: could not delete`; result `Notes: owner, note deleted`.

- Reached from **Delete** on an owner's card, **Delete note** on the note and on Edit.
- The dialog: "Delete this note?", the note's title, "This cannot be undone. The note is removed from your Notes tab and your Timeline for everyone, together with its 8 responses and its reactions." and "A vote rationale made from this note is not affected. It is on chain and stays there." **Delete note** (destructive) and **Cancel**; focus starts on Cancel.
- Delete is a hard delete of the note, its responses, their reactions and its attachments (section 13, item 5). Afterwards the address answers "This note is not available" to everyone, the owner included.
- Failure: "The note was not deleted. The notes service did not respond. The note is unchanged and still visible." with Try again and Cancel.
- Notifications already sent about the note lead to "This note is not available". Whether they are also withdrawn is for the build to settle.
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
- **The owner's list.** `Rationale: choose a note` lists the owner's notes shared with everyone or with delegators, newest first, with title, date and sharing. Only-you notes are not offered there or on the note itself: the boards omit the button on an only-you note. Whether a private draft should also be usable as a source is a small open point (section 16).
- **Nothing links back automatically.** Turning a note into a rationale copies its text at that moment. The note is unchanged, stays editable and deletable, and keeps its sharing. Editing or deleting it afterwards does not change the rationale, and the Delete dialog says so.
- **A delegators-only note becomes public text as a rationale.** Spec 07's `Rationale: review, note not public` requires an acknowledgement. The note itself stays delegators-only.
- **A note does not go on chain by being published**, whatever its sharing. Darlington's direction of 19 November, "Rationales goes directly on chain", is about rationales; nothing in this document sends a note to the chain.

## 11. State matrix

Required behavioural coverage. A row is drawn on page 17 unless it says otherwise.

| Surface | States | Key assertion |
| --- | --- | --- |
| Notes tab (11) | Default (signed out); delegator; signed in, not a delegator; owner; none yet; owner, none yet; loading; loading older notes; could not load; long content; owner, note deleted | Not listed means not counted. A failure leaves the profile frame usable. Empty does not reveal whether restricted notes exist |
| One note (17) | Default (signed out); signed in; owner; delegators only; only you; for delegators, signed out; for delegators, not a delegator; not available; loading; could not load; no responses yet; responses could not load; sending a response; response not sent; long content; just published; changes saved | A restricted note's title and text never reach a reader who may not see them. A failed response keeps its text |
| Editor (14) | Write a note; draft; preview; problems to fix; attaching a file; file not attached; publishing; could not publish; draft restored; signed out; no DRep profile; Edit note; Edit note: sharing more widely; Edit note: saving | Nothing typed is lost by a failure, a sign-out or a refused file. Not on chain is said before publishing |
| Dialogs (7) | Add a link; leave without publishing; delete; could not delete; session ended; share with everyone; remove a response | The safe choice is the one focus starts on for delete, remove and share |
| Specified, not drawn | Reaction failed to save; delegation could not be checked; narrowing the sharing; note changed elsewhere while editing; Edit opened by a non-owner; storage refused for the device draft; published only for me (banner wording); rate limits | Each has its words in sections 4 to 9 |
| Reused | Sign-in, account changed, wrong network, ownership Checking and Unavailable | Spec 04, sections 4 to 7 |

## 12. Responsive, accessibility and localisation

Use spec 03's roles and components. Light and dark. Reference widths 1280, 768 and 375 px with no page-level horizontal scroll.

- From 1024 px the list or the note sits beside its side cards; below, About notes follows the list, and on a note Who can read this and Manage this note follow the text, before reactions. The reading column is at most 720 px wide.
- Breadcrumbs from 768 px; a back link below. The five profile tabs become the "Section" select below 768 px (spec 06).
- Buttons in a dialog and the editor's Publish and Cancel are full width and stacked at 375 px, primary first. Dialogs are sheets within the viewport and scroll inside themselves when tall.
- Reaction buttons wrap to a second row rather than shrink. They are drawn 36 px tall; text links such as Reply, Remove and Read note carry a 44 px hit area; no control is smaller than 24 px, which is the size the boards were checked against.
- Titles, addresses and file names wrap or shorten inside their column; a shortened value is available whole to assistive technology and to copy.
- **Headings.** The note's title is the page's `h1`; headings inside the author's Markdown start at `h2` whatever level the author wrote. Responses is an `h2`.
- **Lists.** The notes are a list of articles, each labelled by its title. "Showing 4 of 12" is text, not only a position. Loading older notes announces how many were added and leaves focus on the first new one.
- **Sharing badges** are words with an icon, never colour alone. A reaction's pressed state is `aria-pressed`, and its accessible name carries the kind and the count ("Like, 12").
- **Editor.** Every field has a visible label and its hint and error tied to it. The character counter is announced at intervals and at the limit, not on every key. Write and Preview are tabs. The sharing choice is a radio group whose options include their sentence. The error summary receives focus and links to each field. A locked form says why (Publishing…, Saving…).
- **Dialogs** follow spec 04, section 3: focus moves in, stays in, and returns to the control that opened it; Escape cancels except while a request is in flight.
- **Status.** Note published, Changes saved, Note deleted, Draft restored and "Your response was not sent" are announced without moving focus; errors that block the task take focus.
- Author-written text is marked with its language when known, and is never passed through interface translation. Dates, numbers and times follow the active locale and the reader's preferences (spec 04, section 15).
- Six UI languages are drawn for the default state of the Notes tab, the note and the editor, at 1280 and 375 px, with one dark board each. Every other state and all seven dialogs are English only. All translations are unreviewed drafts.
- Keyboard order, focus, announcements, zoom and 320 px reflow are requirements here and cannot be executed in a design file.

## 13. Assumptions awaiting Darlington

Darlington was away when this was written. So that one review can settle everything, each open decision was taken at the default below and built into the boards and this document. **None is a decision of his yet.** Overturning one changes what the right-hand column lists.

| # | Decision | Default taken | If he decides otherwise |
| --- | --- | --- | --- |
| 1 | Does a signed-out visitor learn that delegators-only notes may exist? | Yes, as drawn: a general sentence on every DRep's Notes tab, with no count and no titles, and Sign in | Remove the sentence and the Sign in action from About notes on the signed-out Notes boards of pages 15 and 17; section 5.1 item 5 and the first row of section 4 |
| 2 | What does a direct link to a delegators-only note show someone who may not read it? | As drawn: it confirms the note is for delegators, with the author, and shows no title or text | If existence must not be confirmed: both `Note: for delegators …` boards go, every such address answers `Note: not available`, and rule 7 of section 4 and the first two rows of section 6.4 are removed. Signing in from a shared link then has no prompt |
| 3 | What is a draft? | "Only me" is the private draft; unsent text is also kept on the device and restored; no separate draft on the server | A server-side draft needs a draft state on the note, a Save draft button, a Drafts filter, and a decision on whether Only me remains as a fourth meaning. Sections 7.1, 7.3 item 4 and 8, and the editor boards |
| 4 | Where does the owner land after publishing? | On the note, with a "Note published" banner | Staying on the edit form (today's behaviour) or returning to the Notes tab: section 7.3 item 2, the flow "Write and publish a note" and the Publishing link on page 17 and page 12 |
| 5 | What does Delete do? | A hard delete, with the note's responses, reactions and attachments. A rationale already made from it is untouched because it is on chain | A soft delete (hidden, restorable for a time) needs a restore path, a retention period and different dialog wording: section 9 and both delete boards |
| 6 | Widening a delegators-only note that has responses | Warning at the choice and a confirmation dialog, as drawn | If widening is not allowed once there are responses: the Everyone option is disabled with its reason and the dialog goes. If no confirmation is wanted: the dialog goes and the warning stays. Section 7.4 |
| 7 | Who may remove a response, and is there a report or moderation route? | A reader removes their own response. The DRep removing others' responses, reporting, and any moderation queue are **deferred and out of scope**. The ticket's "existing moderation/correction route" does not exist in the source (S10) | Owner removal adds a Remove control and a dialog on others' responses and an audit question (is the removal visible?). Reporting adds a control on every note and response and a place for reports to go; that is a product decision and separate tickets |
| 8 | How unique must a title be? | Unique among one DRep's notes, not across the site | Keeping global uniqueness: the error must explain that another DRep has used the title, which reveals other people's titles, including restricted ones. No uniqueness at all: the duplicate error goes from section 7.2 |
| 9 | Routes | Reading at `/dreps/[drepid]/notes` and `/dreps/[drepid]/notes/[noteid]`; writing stays at `/dreps/workflow/notes/new` and `/dreps/workflow/notes/[noteid]/update` | Moving the editor under the profile (`/dreps/[drepid]/notes/new`, `…/[noteid]/edit`) needs redirects from the two workflow routes: section 3 only. No board changes |

Three further points came up while writing and are not among the nine. They are listed so they are seen, not decided:

| # | Point | What the boards assume |
| --- | --- | --- |
| 10 | Page size of the Notes tab | Ten per load; the boards show fewer |
| 11 | Markdown in responses | A plain text box is drawn; the existing code allows Markdown |
| 12 | Using an only-you note as a rationale source | Not offered |

Where the ticket, the brief and the merged specs were checked against these defaults: none contradicts items 1 to 3 or 5 to 9. Item 4 departs from the behaviour the ticket describes ("redirects to an update route after creation") and from the brief's journey line ("saved, redirected to edit"); both describe today's code rather than record a decision, so the default stands and is flagged here.

## 14. What the build needs from the API

None of it is built by this ticket. Each line is a consequence of sections 2.1 to 10.

| # | Needed | For |
| --- | --- | --- |
| 1 | The reader's identity, delegation and ownership taken from the session on every notes, responses, reactions, attachments and timeline route. No stake key accepted from the client for that purpose | Section 4; S1, S5, S6, S7 |
| 2 | One visibility rule shared by the list, the single note, the timeline, counts, responses, reactions, attachments and notifications | Section 4; S2, S3, S11 |
| 3 | A DRep's notes, newest first, cursor-paged, with the total the reader may see, and for the owner the three counts by sharing and a filter | Section 5 |
| 4 | One note by id, with distinct answers for readable, "for delegators" (carrying the author and nothing else) and not available | Section 6.4 |
| 5 | Create and update bound to the session's DRep; update and delete limited to the owner; only editable fields accepted; server-side validation; title unique per DRep | Section 7; S4, S5, S9, S12 |
| 6 | Delete a note with its responses, reactions and attachments | Section 9; S8 |
| 7 | Responses with an id, their author from the session, one level of replies, paging, and removal by id by their author | Section 6.3; S6 |
| 8 | Uploads limited to the owner, checked for type and size, tied to a note, and removed when unused | Sections 7.1 and 8; S11 |
| 9 | A notification to delegators on first publication only, including when an only-me note is first shared | Section 7.4 |
| 10 | Protection against a note being created twice by a retried request | Section 7.3 |
| 11 | The owner's notes with title, date and sharing for the rationale dialogs | Section 10; spec 07, section 12, item 7 |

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
10. Text typed and not published survives leaving the page, an ended session and a failed request, is restored for the same account only, and is discarded on request.
11. Changing a delegators-only note to everyone requires the confirmation; declining leaves the note and its sharing unchanged.
12. Deleting asks first, removes the note with its responses, reactions and files, and leaves a rationale made from it untouched.
13. The note and the rationale are told apart wherever a note is written or managed: not on chain, editable and deletable, against public and permanent.
14. Loading, empty, failed and not-available are distinct on the tab and on the note; a failure of notes or of responses leaves the rest of the page usable.
15. Desktop and mobile, light and dark, six languages for the interface, keyboard-only and screen-reader checks are run on the built pages. Design renders and a simulated prototype are not evidence of them.
16. Authorisation tests are run against the built API for criteria 1 to 7. The prototype and this document's code reading are not evidence of them.

## 16. Evidence and open limitations

### Penpot source

| What | Where |
| --- | --- |
| File | `1694.io 2.0`, `567e025f-9099-812e-8008-f346ae1e37b3`, read back at revision **824** on 19 November 2026 |
| Page `17 Notes` | [`e56525ae-f41f-5d22-a4da-5367b508198b`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=567e025f-9099-812e-8008-f346ae1e37b3&page-id=e56525ae-f41f-5d22-a4da-5367b508198b), 194 boards in 49 states |
| Page `15 Profiles` | `db24d758-99a3-5fdc-b6ad-82a139451c84`: five `Notes` boards in the profile frame replace the placeholder |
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

### One correction made while writing this document (revision 811 to 824)

Reading the boards back for this document found a drawing error: the three `Note: delegators only` boards (1280 px light, 1280 px dark, 375 px light) were headed "Responses (3)", drew four, and ended in the link "Show -1 more responses". The generator subtracted a fixed four from the total. It now draws no more responses than the heading counts, counting replies, and no "Show more" link when all are shown.

- Before writing, the live file (revision 812) was compared with the verified read-back of revision 811 object by object with text layout data removed: 0 of 146,500 objects differed, and the page order was the same. 811 to 812 was the editor being opened, not an edit.
- The guarded writer then replaced 131 boards on page 17 and nothing else: the 3 corrected boards, and 128 boards below them on the canvas that moved up by 176 px with identical content (checked by comparing every object's position relative to its board, its size, name and text). No other page, component, colour or text style changed.
- The three boards lost their fourth response and with it the "Remove" link to the remove-a-response dialog, so page 17 now has 699 links where revision 811 had 702. That dialog is still reached from `Note: signed in` and the other signed-in states.
- Result: revision 824, written and read back; the read-back matches the build on every board; no broken component, shape or link reference.

### Checks

Two columns, because most of the checking was done at revision 811 and only part of it was repeated after the correction.

| Check | At revision 811 (19 November 2026, carried forward) | Repeated for this document at revision 824 |
| --- | --- | --- |
| Boards exist as cited | — | Yes: 194 boards in 49 states on page 17, read from the file; every id in the tables above was taken from that read |
| Write and read-back | 779 to 811 verified, 0 broken references | 812 to 824 verified, 0 broken references; 11,722 component copies, 2,246 links with a destination in the whole file |
| Containment, target size, overlap and contrast | Whole file: 370,588 checks, none failed | **Not repeated for the whole file.** On the 3 corrected boards: every object inside its board (167, 167 and 150 objects) |
| Text fits its box, from the font files | Whole file: 70,535 texts, none failed | The 3 corrected boards: 86, 86 and 73 texts, none failed. The other 191 boards are unchanged apart from position |
| Structure | Offline structural audit: 0 errors, 0 warnings over 146,500 objects. Penpot's own validation in the editor: no errors | **Not repeated** |
| Rendered by Penpot | All 194 boards of page 17 and 18 others; 15,544 text blocks, none taller or wider than its box | 5 boards: the 3 corrected ones, `Notes: delegator` at 1280 px light and `Note: for delegators, signed out` at 375 px light. The assistant looked at the responses area of two of them (1280 px light, 375 px light): three responses under "Responses (3)", no "Show more" link |
| Prototype targets | 702 links and 39 external links on page 17, all resolving, none to another page | 699 links and 39 external links on page 17, all resolving to a board on page 17; 4 flows |
| Clicked in Penpot's viewer | 17 attempted: 15 landed where the file says (9 on page 17, 2 on page 15, 4 on page 12); 1 not run (the test browser crashed before the click on the title field of Write a note); 1 has no link by design | **Not repeated** |
| Library | 170 components in 42 variant sets, no broken reference | No component added, removed or changed by the write |
| Source findings (section 2.1) | Read at `5f7bbef8` | Each re-read in the code at the same commit, which is still the head of `release/2.0.0`; S5, S7, S11 and the second half of S12 were added in this pass |

Evidence is kept in the conversation's Files: evidence for revision 811 `99fbe25e2035498eb64a36b3f75dd8df` (CHECKS-242.md, audit reports, contact sheets); the read-back of revision 811 `3edade15823f416e953a2962ecaf9b78`; the read-back of revision 824 `19b195bb66fd4f60a5c5296588061448`. Generators with the correction and the working notes `fab517cd2d7a461796334d151b0ce7ae`; the build written as 824 `5235a6aeb3154c56b5abe01c516d9662`; the five renders at 824 `ad4bacb9eb664d96944b1f3107aa69a3`.

### Not checked, and open

- **No independent design review** of page 17. The assistant that drew the boards also checked them.
- **Translations are unreviewed drafts**, and cover only the default state of the three screens.
- **No board at 320 px; no 200% zoom or reflow test.** Keyboard order, focus and announcements are written requirements.
- **No behaviour of any API was exercised**: not the notes routes, uploads, notifications or delegation lookups. Section 2.1 is a reading of the code. Nothing there was reproduced against a running service, and no attempt was made to read a restricted note on a deployed site.
- **The findings in section 2.1 describe what is deployed today.** Whether S1 to S7 and S11 wait for the 2.0 build or are fixed sooner on the current site is not decided here.
- The whole-file geometry, contrast and structure audits and Penpot's validator were not re-run after the correction; the click test was not re-run. The one click that did not run at 811 (the title field of Write a note) is still not run.
- Nine decisions are assumptions (section 13). Three more points are listed there undecided.
- Specified and not drawn: the states in the "Specified, not drawn" row of section 11.
- The mark tying a reply to its parent response is an 8 px stub on the boards; it should run the height of the reply. Cosmetic, left for the next write.
- Links at 768 px light and 375 px dark exist only between the states drawn at those sizes. `Send response` at 375 px dark has no link because the sending state is not drawn there.
- On page 15, "Write a note" on the owner profile boards has no link: the editor is on pages 12 and 17, and Penpot's viewer does not follow a link to another page.
- The delegation rule (rule 1 of section 4) was written from the design intent; how current the delegation record used by the server is was not traced.
- Build ticket [#335](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/335) still carries a "(check)" to be pointed at the ticket that delivers the owner's notes list. No build tickets were filed or changed with this document.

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
[b-nc-all]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.controller.ts#L21-42
[b-nc-single]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.controller.ts#L43-46
[b-nc-upd]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.controller.ts#L54-58
[b-ns-single]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L56-72
[b-ns-reg]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L74-97
[b-ns-409]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L100-106
[b-ns-upd]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/note/note.service.ts#L110-129
[b-nr-feed]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/repository/voltaire/note.repository.ts#L62-82
[b-nr-where]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/repository/voltaire/note.repository.ts#L46-60
[b-nr-drep]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/repository/voltaire/note.repository.ts#L91-148
[b-dc-act]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/drep/drep.controller.ts#L83-124
[b-cc]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/comments/comments.controller.ts#L15-47
[b-cs]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/comments/comments.service.ts
[b-cs-rm]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/comments/comments.service.ts#L56-72
[b-rc]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/reactions/reactions.controller.ts#L6-28
[b-ac]: https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/blob/5f7bbef861ab74c5bafd3a5fadd12ad9da9a6a87/backend/src/attachment/attachment.controller.ts#L21-59
