# 23 — Voting Center: moderation, notifications, the constitutionality checklist and downloads

Design for [UI/UX 28 (#572)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/572): reporting and hiding notes, the reviewer's queue for them, rate limits, the DRep's own hide and report for notes only they can read; in-app notifications for the Voting Center in the existing notification list; a checklist that helps a DRep test an action against the Constitution; and CSV downloads. Written 6 December 2026 against `release/2.0.0` at `75219d73`.

It builds on [spec 19](19-voting-center.md) (sections 1, 5, 7 and 9: the rules), [spec 20](20-voting-center-drep.md) (the DRep's action review and its notes list with Hide and Report, decision 8; the rationale page and the place it keeps for the checklist, section 9; drafts kept on the device, decision 11), [spec 21](21-voting-center-delegator.md) (the delegator's live actions and the note), [spec 22](22-voting-center-records-and-matching.md) (the Your record tab), [spec 18](18-review.md) (the reviewer's queues, the allow-list, the not-found refusal, English only) and [spec 03](03-design-system-and-shell.md) (the notifications dropdown), and on the code as it is: [`NotificationDrawer.tsx`](../../../frontend/src/components/molecules/NotificationDrawer.tsx), [`notifications.service.ts`](../../../backend/src/notifications/notifications.service.ts), [`notification.entity.ts`](../../../backend/src/entities/notification.entity.ts) and [`comments.service.ts`](../../../backend/src/comments/comments.service.ts).

**Penpot:** file `1694.io — 36 Voting Center: moderation, notices, checklist and export`, page `36 Voting Center: moderation, notices, checklist and export`, 418 boards in 46 families, revision 94. It is a new file linked to the shared library; the main file, the library and the files `33 Voting Center` to `35 Voting Center: records and matching` were not changed. The DRep's action review, the rationale page, the delegator's live actions and the record are those files' boards drawn again by the same generator, changed only where this design adds something. Board names end in `— width — theme`; language boards add ` · de`, ` · ja`, ` · sw`, ` · vi` or ` · zh` before the width.

Every delegator, DRep, reviewer, action, note, report, address and figure on the boards is invented. Each board says so in a note under the page. The checklist's items and citations are not invented: they are taken from the [Constitution in force since epoch 609](https://github.com/IntersectMBO/cardano-constitution/tree/main/cardano-constitution-2) (anchor hash `b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52`).

## 1. Scope

In: report a public note; the reviewer's queue and decision; "Hidden by 1694.io" with its reason wherever 1694.io shows a note; the author's view of a hidden note and one request for another review; rate limits for notes and reports; the DRep's own hide, and their report of a note for them only; six notifications in the existing list, plus the two moderation outcomes; the constitutionality checklist per action type; downloads of a delegator's answers, their DRep's votes, and every response to a survey.

Out: email or push delivery (in-app only for now; event delivery moves to Adder later, spec 19 decision "Notifications"); notification settings; deleting anything from IPFS or the chain, which 1694.io cannot do; a public results page for surveys ([#562](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/562), Future), where the survey download will also sit; translation review by native speakers.

## 2. What exists and is reused

| Need | Reused | Changed here |
|---|---|---|
| Shell, parts | Spec 03 and the shared library | Nothing. No new library part |
| Notes as the DRep reads them | Spec 20, section 7: each note with Hide and Report links | Their dialogs and states (section 3) |
| Moderation of user text | None. Spec 08 recorded that no report, hide or review route exists for notes or responses (S10); [`comments.service.ts`](../../../backend/src/comments/comments.service.ts) has none either | A report, a queue, a hide that is display only, rate limits |
| A reviewer | Spec 18: an allow-list of stake addresses checked on the server on every request; `/review` queues; the site's not-found page for anyone else; English only | A sixth queue, **Notes reported**, at `/review/notes` |
| The notification list | [`NotificationDrawer.tsx`](../../../frontend/src/components/molecules/NotificationDrawer.tsx): the bell with the unread count, a 320 px popover with a title, each item's subject, Markdown message, date, "Unread", Mark as read or unread, Mark all read, and its signed-out, session-unavailable, loading, error and caught-up states; the `Notification` entity (title, message, type, read, archived, recipient, `sourceNoteId`) | The Voting Center's notices, each with one link; the time line also gives the epoch (spec 03 asked for it); a dedupe key (section 4.3); the caught-up line names the Voting Center |
| The checklist's place | Spec 20, section 9: a place kept under the rationale's buttons; drafts kept on the device per action and DRep | Filled (section 5) |
| The record | Spec 22: the Your record tab | A Download your record card under the match panel |
| CSV | The budget list's Download CSV ([UI Build 15.21](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/594) names it) | Three files (section 6) |

## 3. Moderation

### 3.1 Where a note is read, so where it can be reported

On 1694.io a note is read in two places today: by the DRep it was sent to, in the notes list of the action review (spec 20, section 7), and by its author, on their own answer (spec 21). Other delegators do not see each other's notes. So the reporter of a note is, for now, a DRep. The same "Report" link and "Hidden by 1694.io" fold apply wherever 1694.io shows notes later (for example a public results page from #562).

### 3.2 Reporting a public note

[`Report a note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=5d1e4369-37d6-52e3-a107-ae85ebbbf6ad) ([`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=be74c99d-e02e-59c8-abcf-41a7350e2152) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=6e442912-91f5-541e-b2ec-43928fa7e2c1) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4eaaca9b-2206-5bea-ac42-bddf2f176b78)): a dialog over the action review. It quotes the note (choice, Public, date, credential, text), then **What is wrong with it?** with five reasons, each with one line:

| Reason | Line under it |
|---|---|
| Spam or advertising | Selling something, links that have nothing to do with the action, or the same text again and again. |
| Insults, threats or harassment | Attacks a person instead of saying what the writer thinks of the action. |
| Someone’s personal information | A home address, phone number or other detail that identifies a private person. |
| Illegal content | Something that is against the law to publish. |
| Something else | Say what is wrong in the details. |

**Details, optional**, up to 500 characters (required for Something else). Then what a report does, in three bullets: a person at 1694.io reviews it and, if it breaks the note rules, hides it and shows the reason in its place; it stays on IPFS and linked from its answer on chain, and the answer keeps counting, because 1694.io cannot delete either; the reporter gets a notification with the outcome, and the author is not told who reported. **Send report**, **Cancel**.

After sending: [`Action review: note reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c31c8655-7d02-5ba7-9fe2-8b5f2fa54c5e): "Report sent" over the list, and the note keeps its place with a badge **Reported by you**. One report per note per account; the Report link is gone from a note already reported.

States: [`Report a note: could not send`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=b3ea632b-d83a-5adf-b914-49735877cd41) (nothing sent, choices kept, Try again); [`Report a note: too many reports today`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99128be6-7fff-55c7-8e23-389b0972edb4), the rate limit (section 3.7), which offers **Hide it for me** instead.

### 3.3 A note for the DRep only

1694.io cannot read it: it is sealed to the DRep and its author (spec 19, section 5). So only the DRep can hide or report it.

- **Hide** works as for any note (section 3.5).
- **Report** opens [`Report a note for you only`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=340f4ec1-a751-5e2b-b267-5c6d5d504aea): the same reasons and details, and a box: "1694.io cannot read this note. It is sealed to you and its author. To report it, this browser shares the key to this one note with 1694.io’s reviewers, so they can open it and check that it is the note on IPFS. Your other notes stay sealed." A ticked checkbox, **Share this one note with the reviewers**, is required to send. Technically the DRep's browser sends the note's content key (the key the envelope wraps for each recipient), never the DRep's note key; it opens that envelope only. The reviewer's browser opens the note and checks it against the envelope on IPFS ([`Review: a note shared by its DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8bfa851c-263b-5e3d-895e-c26816246c89)); the server stores the shared content key with the report and deletes it when the report is decided.
- Sending also folds the note away for the DRep ([`Action review: a note for you only, reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1579d14e-314a-5699-9a9e-3f8a1206e2f8)).

A reviewer who hides such a note hides it for the only two who can read it: the DRep and the author.

### 3.4 Hidden by 1694.io

Wherever 1694.io shows a hidden note, it shows a fold in its place ([`Action review: a note hidden by 1694.io`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=90f9c818-1ba5-518a-88d0-43ea55f3f121)): the badge **Hidden by 1694.io**, the choice, Public or For you only, the date and the credential, and: "Reason: Someone’s personal information. Hidden on 5 Dec 2026 after a review. The note is still on IPFS and linked from its answer on chain, so other sites may show it. The answer still counts." There is no "show anyway": a note hidden for personal information must not be one click away. The answer is counted in every figure as before; only the text is hidden. The API returns no text for a hidden note to anyone but reviewers; the response itself is returned and counted ([UI Build 15.13](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/586) test).

### 3.5 The DRep's own hide

**Hide** on any note folds it away for that DRep only ([`Action review: notes hidden by you`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3ecc0257-a500-5fd4-b130-8de6785de5ad)): "Hidden by you" with **Show again**, and a line above the list, "You hid 2 notes. A note you hide is folded away for you only. Its answer still counts in every figure above, and nobody is told." with **Unfold the 2 hidden notes**. It is kept per DRep on the server for public notes and in the browser, with the draft, for notes for them only (the server cannot tell which note it is without the DRep's key).

### 3.6 The author

On their live actions ([`Signal: your note was hidden`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9362019c-85e6-54f6-bdd8-51a20b545606) · [`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bfe8f299-bf77-5941-a929-18f1ba2005ce)) the answer card keeps "Counted · Your answer: No" and adds a box: **Hidden by 1694.io**, "Your public note was hidden on 5 Dec 2026. Reason: Someone’s personal information. It is still on IPFS and linked from your answer on chain, so other sites may show it. Your answer still counts, and Kijani Governance still sees your choice." **Ask for another review** sends an appeal to the queue; it can be asked once per note ([`Signal: another review asked for`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bbf032a7-79e7-5652-a25a-0fe79d3b4ed1)). A new answer with a new note replaces the hidden one, subject to the rate limits. The author is also told by a notification (section 4.2).

### 3.7 Rate limits

1694.io can only limit what is written through 1694.io: it uploads the note and builds the transaction. A response with a note made by another tool is still indexed and shown, and can still be reported and hidden.

| Limit | Applies to | Message | API |
|---|---|---|---|
| 3 notes on one action in 24 hours | A stake credential | [`Signal: note limit for this action`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=93ed3eb8-31e3-555b-a7f5-069bc82326f6): "You have sent 3 notes on this action in the last 24 hours. That is the most 1694.io takes on one action in a day. You can send your answer without a note now, or add a note after 14:20 tomorrow." Save note is disabled; the note is kept on the device | `429`, code `NOTE_LIMIT_ACTION`, `retryAt` |
| 20 notes in 24 hours, across actions | A stake credential | [`Signal: daily note limit`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=934fd887-e549-587c-92d1-b3b981a1d1cc): "You have sent 20 notes in the last 24 hours…, or add notes after 09:05 tomorrow." | `429`, code `NOTE_LIMIT_DAY`, `retryAt` |
| 10 reports in 24 hours | An account | [`Report a note: too many reports today`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99128be6-7fff-55c7-8e23-389b0972edb4) | `429`, code `REPORT_LIMIT_DAY`, `retryAt` |

A changed note counts as a new note; an answer without a note is never limited. Windows are rolling 24 hours; the time shown is the reader's local time.

### 3.8 The reviewer's queue

A sixth queue in spec 18's list, **Notes reported**, at `/review/notes` ([`Review: Notes reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0872924b-8af7-5d3a-88b3-75016adef5a9) · [`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=ee803f7f-b076-5f57-a137-3c919feebd6a) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=eb2554d9-f817-5608-9292-6fb1c33ce5b1) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9ee87533-008a-5488-985e-cfc4ff7c52fa)); it counts in the account menu's "Review · N waiting". One row per note with open reports or an appeal, oldest first: the note's first words and where it is (Public note or For the DRep only, shared by the DRep · the action); the reason most given and the number of reports; when it was first reported; **New** or **Appeal**. Anyone not on the allow-list gets the site's not-found page at every `/review/notes…` address and a `404` from the API ([`Review: not on the list`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1edf609e-1ab1-5046-b7c8-eb3d8c021f88)).

One note ([`Review: a reported note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0832ec3a-5714-511a-affa-4a8278e4471a)): the note in full; author credential, answer, the DRep it went to, when and through which site it was written, its IPFS address and whether its hash matches the answer on chain; every report with its reason, details and reporter (reviewers see who reported, so that a run of reports can be judged); and the author's history on 1694.io (notes written, hidden before, reports). The decision panel:

- **Keep the note**: the reports are closed and the note shows as before. The reporters are told.
- **Hide it on 1694.io**, with **Reason shown** (one of the five reasons, preset to the most given): the note is folded away as in section 3.4.

**What this does** says, for the choice made, what changes on 1694.io, what does not change (the note on IPFS and the answer on chain), and the exact words the author is sent. **Save decision**. Then [`Review: Notes reported, decision saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=dca6d67c-65c5-501b-bfe7-ca1537d804bf); or [`Review: decision could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9f69ba50-30c0-5098-8f6f-03289c6b827e) (nothing changed, nobody told).

An appeal ([`Review: an appeal`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3de1ef7a-39d6-5e40-9130-5b508e4c608a)) shows the author's request, when it was hidden, by whom and why, and offers **Keep it hidden** or **Show it again**. Decision 7: a different reviewer from the one who hid it should take an appeal when the allow-list has more than one.

### 3.9 What each decision writes

| Decision | On 1694.io | The author is told | Reporters are told |
|---|---|---|---|
| Keep | Nothing changes | Nothing | "The note you reported on *action* was kept: it does not break the note rules." |
| Hide | Fold "Hidden by 1694.io · *reason*"; the API stops returning the text | "Your note on *action* was hidden by 1694.io: *reason*. Your answer still counts. You can ask for another review." (the same words for a public note and a note for the DRep only) | "The note you reported on *action* is now hidden on 1694.io: *reason*." |
| Appeal, keep hidden | Nothing changes | "Your note on *action* stays hidden: *reason*. A second reviewer looked at it after you asked." | Nothing |
| Appeal, show again | The fold is removed | "Your note on *action* is shown again on 1694.io." | Nothing |

No decision is written on chain, and no public record of moderation is kept beyond the fold itself. Each decision is kept with the reviewer's stake address and time for the reviewers' own history.

## 4. Notifications

### 4.1 The list

The existing popover from the bell ([`Notifications: delegator`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4b58d73b-b907-5e5d-b644-15abb829872e) · [`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8cdfc304-14c2-5a80-9eaa-84bbd6b9c9fa) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1213ceaf-16c4-56d5-8ed6-89ff9b7ce119) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c5ab3aa8-8df6-5c0f-b66a-d1d62dde713d); scrolled to its end: [`Notifications: delegator, scrolled to the end`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a5448e0a-0418-51f1-b33e-b9cc3fb63ec6); for a DRep: [`Notifications: DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fad947de-9f15-561a-88cb-1a2f35200440), [`Notifications: DRep, scrolled to the end`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a57aae3e-eb63-5241-9dd4-9ad6f18c0cc4)). Nothing about it changes but its content: each notice is its subject (bold), a message of one or two sentences that names the action in quotes, **one** link on its own line, then "2 hours ago · epoch 612 · Unread" and Mark as read. Unread notices come first, newest first, as the service already sorts them. The bell's count is the unread count.

The component renders each message as Markdown, and an action's title, a DRep's name and a reply come from chain metadata or from users. So every such value is escaped for Markdown before it goes into a message (it shows as plain text: no link, image, heading or emphasis of its own), and the one link is built by 1694.io: a path on the site, or for N4 the rationale's `ipfs://` address through the site's IPFS gateway. A rationale anchor that is not `ipfs://` gets See your record instead. The list scrolls inside the popover, whose height is the space below the bell.

States are the component's: [`Notifications: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=87ca79ae-84b4-5a21-a70f-ac83803a200d), [`Notifications: all caught up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4ba35ba-acf6-5349-8c20-8870d3bce2e7) (its second line becomes "New actions, votes and replies in the Voting Center, and notes from the DRep you delegate to, appear here."), [`Notifications: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99fbda49-fc34-5a02-a652-cd77626b9e1b), [`Notifications: signed out`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8e594f17-a582-57d4-8498-6aab7ce48bb8).

### 4.2 Triggers

One notice per recipient per event. "Delegator" means an account that has signed in with a stake key delegated to a registered DRep; "DRep" an account signed in with a registered DRep key (#561).

| # | Trigger | To | The event that fires it | Subject | Message | Link |
|---|---|---|---|---|---|---|
| N1 | New action | DReps | A governance action is indexed (db-sync) | New action to vote on | “*title*”, a *type*, closes at the end of epoch *E*. | Open it → the action review |
| N1 | New action | Delegators | The action's survey is settled: linked at indexing, pinned by an admin, or 1694.io's own survey confirmed on chain (spec 19, section 4) | New action to answer | “*title*” is open until the end of epoch *E*. | Answer it → live actions |
| N2 | Deadline in 1 epoch | DReps who have not voted; delegators who have not answered | The first block of the action's last epoch (the epoch at whose end it expires) | Closes in under one epoch | “*title*” closes at the end of epoch *E*. You have not voted. / You have not answered it. | Open it / Answer it |
| N3 | My DRep voted | Delegators of that DRep at the vote's slot whose latest counted answer is the same, or who did not answer | The DRep's vote is seen on chain | *DRep* voted | They voted *Yes* on “*title*”, as you answered. / They voted *Yes* on “*title*”. | See your record |
| N4 | My DRep voted against my signal | Delegators of that DRep at the vote's slot whose latest counted answer differs | The same vote event. It replaces N3 for them: never both | *DRep* voted against your answer | They voted *No* on “*title*”. You answered *Yes*. | Read their rationale (IPFS) or See your record when there is none or its anchor is not `ipfs://` |
| N5 | A DRep replied | That DRep's current delegators who answered the action | A reply is posted (spec 20, section 12; kept by 1694.io). Editing does not notify again | *DRep* replied | On “*title*”: “*first 120 characters*…” | Read the reply → Your record, where the replies are listed (#773) |
| N6 | My sponsored transactions are used up | The wallet | The wallet's 10th sponsored transaction is confirmed (spec 19, section 7) | Your sponsored transactions are used up | 1694.io paid the fees of your first 10 transactions. From now on your wallet pays, about ₳ *fee* a transaction. | None |
| M1 | Note hidden | The author | A reviewer saves Hide (or keeps it on appeal) | Your note was hidden | Section 3.9 | See why → live actions |
| M2 | Report decided | Each reporter | A reviewer saves Keep or Hide | Your report was reviewed | Section 3.9 | See the note → the action review |

A re-vote is a new vote event: N3 or N4 again, with the new choice. A rolled-back vote or response removes its notice if it is still unread, and leaves a read one.

### 4.3 One place for the trigger logic

The triggers live in one service that takes events, so that Adder can feed it later instead of the db-sync poller: `GovActionIndexed(actionId)`, `SurveySettled(actionId, survey)`, `EpochStarted(epoch)`, `DRepVoteSeen(txId, drepId, actionId, vote, slot)`, `DRepReplyPosted(replyId)`, `SponsoredTxConfirmed(wallet, count)`, `NoteHidden(noteId)`, `ReportDecided(reportId)`. Each notice is written with a dedupe key, unique per recipient, so that reprocessing an event never adds a second notice:

| Notice | Dedupe key |
|---|---|
| N1 | `new-action:{role}:{actionId}`, `role` being `drep` or `delegator`, so an account that is both gets both notices |
| N2 | `deadline:{role}:{actionId}` |
| N3, N4 | `drep-vote:{voteTxId}:{actionId}` (one key for both, so a recipient gets one or the other) |
| N5 | `reply:{replyId}` |
| N6 | `sponsored-used-up` |
| M1 | `note-hidden:{noteId}:{decisionId}` |
| M2 | `report-decided:{reportId}` |

The `Notification` row gains `dedupeKey` (unique with `recipient`) and keeps `type` `info` for all of these. The existing vote-driven example, `processEntityVoteNotifications`, becomes N3/N4 and stops writing its own message.

## 5. The constitutionality checklist

### 5.1 Where and how

In the place spec 20 kept for it on the rationale page, under the rationale's buttons ([`Rationale: with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a13789f9-8236-5e45-97d2-73fd903570e4) · [`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4bf7ba2c-6b11-54e4-bb47-822124de0988) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c72b4f96-7099-5589-b49a-fee91738496f) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=6c47d786-2fe7-5e79-ac29-e1c377868fc0)). A card, **Check the action against the Constitution**: "A checklist for treasury withdrawals, drawn from the Constitution in force since epoch 609. Mark what you have checked. It is your own reading: 1694.io gives no verdict." Then the checklist's version and the Constitution's hash, **Read the Constitution**, and a count: "9 of 10 marked · 7 yes · 1 no · 1 not sure". Never a pass, fail, score or colour for the whole.

Each item: the question; its citation, a link to that section of the Constitution page (spec 13); three choices **Yes**, **No**, **Not sure** (none chosen at first; choosing the chosen one again clears it); **Add a comment**, a text of up to 200 characters. Items are in two groups: the ones for every action, then the ones for the action's type. At the end: **Add the checklist to my rationale** (off by default) with "It goes at the end of your rationale as a short list with your comments, and is public with it. It counts toward the 10,000 characters.", "Saved on this device with your draft", and **Review**, the same as the button above the card.

Marks and comments are saved with the rationale draft, per action and DRep, on the device, as the draft is (spec 20, decision 11): nothing goes to the server. If the Constitution in force changes while a draft has marks, the card says "The Constitution changed since you marked this. Check the items again." and keeps the marks.

### 5.2 The lists

Version 1, for the Constitution in force since epoch 609. Every action type gets the three items for every action, then its own.

| Type | Item | Citation |
|---|---|---|
| Every action | The action links its document by URL and hash, and the document is the one on chain | Article II, Section 6.1 |
| | The document gives a title, an abstract, a justification and supporting material | Article II, Section 6.2 |
| | Nothing in the action works against a Tenet of Article I | Article I, Section 1 |
| Treasury withdrawal | It states the purpose, the delivery period, the costs, and when the ada might be refunded | Article II, Section 7.1 |
| | It says whether the recipient received ada from the treasury in the last 24 months | Article II, Section 7.2 |
| | It stays within the Net Change Limit for the period | Article II, Section 7.3 · Appendix I, TREASURY-01a and TREASURY-02a |
| | It sets aside ada for periodic independent audits and oversight metrics | Article II, Section 7.4 |
| | It names one or more administrators who monitor how the funds are used | Article II, Section 7.5 |
| | Ada an administrator holds stays in separate accounts that can be audited, delegated to Always Abstain and not to a stake pool | Article II, Section 7.6 |
| | The withdrawal is in ada | Appendix I, TREASURY-03a |
| Protocol parameter change | Every parameter it changes is named in Appendix I | Appendix I, PARAM-01 |
| | Each new value is inside the guardrails for that parameter | Appendix I, sections 2.1 to 2.5 |
| | It had the technical review and scrutiny the guardrails ask for | Article II, Section 6.3 |
| | It changes no parameter that cannot be updated | Appendix I, section 2.7 |
| Hard fork initiation | The new protocol version follows the current one: the same major version with a higher minor, or the next major with minor 0 | Appendix I, HARDFORK-01 to HARDFORK-03 |
| | At least 85% of stake pools by active stake run a node that can process the new version | Appendix I, HARDFORK-04a |
| | Any new parameter is in Appendix I with guardrails and in the Genesis file, and any deprecated one is marked there | Appendix I, HARDFORK-05 to HARDFORK-07 |
| | A new Plutus version has a cost model that covers each of its primitives | Appendix I, HARDFORK-08 |
| | It had the technical review and scrutiny the guardrails ask for | Article II, Section 6.3 |
| Update committee | The Constitution has been ratified on chain | Appendix I, UPDATE-CC-01a |
| | The size and terms keep the committee working, and terms stay staggered | Article III, Section 2 |
| | After a state of no confidence or a removal, the members come from the published election process | Article III, Section 3.2 and 3.3 |
| New constitution | A new guardrails script, if it names one, is consistent with the Constitution | Appendix I, NEW-CONSTITUTION-02 |
| | It defines guardrails for any parameter a hard fork introduced | Appendix I, NEW-CONSTITUTION-01a |
| No confidence | You know its effect: until the committee is reinstated or replaced, only Info actions can go forward | Article III, Section 3.1 |
| Info action | The three items for every action only. Appendix I, section 8: no guardrails apply, and an Info action is not enacted | |

Drawn: the treasury withdrawal list ([`Rationale: with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a13789f9-8236-5e45-97d2-73fd903570e4)) and the protocol parameter change list ([`Checklist: a protocol parameter change`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=f7f4c2d2-8982-5a46-adfe-87df36084702)).

### 5.3 The data file

One versioned file, `frontend/src/lib/votingCenter/constitutionChecklist.v1.ts` (or JSON beside it): `version`, the Constitution's `anchorHash` and `inForceFromEpoch`, `common` items and `byType` items keyed by the ledger's action type (`TreasuryWithdrawals`, `ParameterChange`, `HardForkInitiation`, `UpdateCommittee`, `NewConstitution`, `NoConfidence`, `InfoAction`). Each item: a stable `id` (for example `treasury.audit-allocation`), a message key for its question, and its citation as data (`{article: "II", section: "7.4"}` or `{appendix: "I", guardrail: "TREASURY-03a"}`), from which the link to the Constitution page is built. A new Constitution means a new version file; a draft keeps the version it was marked with.

### 5.4 Added to the rationale

With the box ticked, the review shows and the CIP-100 file carries, after the DRep's text and a blank line ([`Rationale: review, with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e0acee62-b16d-577b-b37f-dc28160a3d8e)):

```
Constitutionality checklist: my own reading, checklist version 1, Constitution in force since epoch 609.
- Yes: The action links its document by URL and hash, and the document is the one on chain (Article II, Section 6.1)
- No: It sets aside ada for periodic independent audits and oversight metrics (Article II, Section 7.4) My comment: Only 1% is set aside for audits and no auditor is named. I asked the proposers to name one.
```

Only marked items, in the list's order, in the language of the page. It is text inside the rationale, not a separate field, so every tool shows it.

### 5.5 States

[`Checklist: nothing marked yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8942821d-c518-5cc2-be06-a8be430fd369), [`Checklist: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=d2ebef0e-0969-54cc-8e98-e8d73f8c1a83), [`Checklist: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3b0ecc8a-425e-59ee-8583-ed6c2ea8848f) (the rationale is not affected; Try again), [`Checklist: comment too long`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=92832f98-85c1-5e15-b5fa-79814f23c07a) ("This comment is 236 characters. The limit is 200. Shorten it by 36 characters."), [`Checklist: action closed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bc03c462-b5f7-5c73-8f9c-5b9b3644accf) (marks shown, read only; they can no longer go into a rationale).

## 6. Downloads

### 6.1 Where

- **The delegator's record** (spec 22's Your record tab): a card **Download your record** under the match panel, or after it below 1024 px ([`Record: downloads`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fff7deae-5956-52a6-bee0-70d12632046c) · [`375`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=70860f24-4dea-520b-a87b-22db50db11f1) · [`768`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1945cc55-997d-5764-b7c8-27ca532c3314) · [`1536`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a4c4c1e7-db1f-552b-b7a9-dbbf4deacdcc)): "CSV files for a spreadsheet. They hold what is on chain or public. A note for your DRep only is never in them, only that there was one." Two rows, each with its size and **Download CSV**: **Your answers** and ***DRep*’s votes**.
- **Every response to a survey**: in the action review, under "Survey this action uses": **Download every response (CSV)** and "1,214 responses from every role: the choice, the credential, whether it counted and, if not, why." ([`Action review: survey responses`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=32f52047-6692-5ed0-91fc-1cf362626d51)). The responses are public, so the API serves this file to anyone. Because anyone can ask for it, the file is built from the index once and kept until a new response to the survey is indexed, it is streamed rather than built in memory per request, and the endpoint has the rate limit of the other public endpoints. It is placed where surveys are shown today, and goes on the public results page when #562 draws one.

### 6.2 Files and columns

UTF-8 with a header row, comma separated, quoted as RFC 4180 requires (a field with a comma, a quote or a line break is quoted, and a quote is doubled). Times are ISO 8601 in UTC; ada amounts are whole lovelace; identifiers are bech32 (CIP-129 for actions and DReps); booleans are `true` or `false`; empty means not applicable. The date in a file name is the day it was made, in UTC.

The files are for spreadsheets, and titles, names and survey option texts come from chain metadata. A text field that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is written with a leading `'` so a spreadsheet reads it as text and never as a formula (CSV injection). Identifiers, numbers, times and codes are written as they are.

**Your answers**: `1694io-my-answers-YYYY-MM-DD.csv`, one row per answer sent, newest first, replaced ones included.

| Column | Example |
|---|---|
| `action_id` | `gov_action1…` |
| `action_title` | Withdraw ₳ 1,240,000 for open-source stake pool tooling, 2026 |
| `action_type` | `TreasuryWithdrawals` |
| `survey` | `5f1c…a09e#0` (definition transaction id and index) |
| `survey_source` | `linked`, `pinned` or `1694io` |
| `answer` | `yes`, `no` or `abstain` |
| `answered_at`, `answered_epoch` | `2026-12-04T09:12:44Z`, `612` |
| `response_tx` | the transaction id |
| `latest` | `true` if it is the answer that counts now |
| `counted`, `excluded_reason` | `true`, empty; or `false`, `replaced` (section 6.3) |
| `drep_id_when_answered` | `drep1…` |
| `note`, `note_uri`, `note_hidden_by_1694io` | `public`, `ipfs://…`, `false`; `public`, empty, `true` for a note hidden by 1694.io; `drep_only` with the sealed envelope's address; `none` |

***DRep*’s votes**: `1694io-drep-votes-<drep id>-YYYY-MM-DD.csv`, one row per vote transaction, newest first.

| Column | Example |
|---|---|
| `drep_id`, `drep_name` | `drep1…`, Kijani Governance |
| `action_id`, `action_title`, `action_type` | as above |
| `vote` | `yes`, `no` or `abstain` |
| `voted_at`, `voted_epoch`, `vote_tx` | |
| `latest` | `true` if it is the vote that counts now |
| `rationale_uri`, `rationale_hash` | from the vote's anchor |
| `rationale_checked` | `matched`, `mismatch`, `not_fetched` or `none` (spec 22, decision 9) |
| `your_answer`, `match` | the downloader's latest counted answer, and `matched`, `did_not_match` or empty (spec 22's rules) |

**Every response to a survey**: `1694io-survey-<definition tx id>-<index>-responses-YYYY-MM-DD.csv`, one row per response in the survey, in chain order, with the columns CIP-179 recommends for an export.

| Column | Example |
|---|---|
| `survey`, `action_id` | `5f1c…a09e#0`, `gov_action1…` |
| `response_tx`, `position`, `slot`, `time`, `epoch` | position is the index in the label 17 payload |
| `role` | `drep`, `spo`, `cc` or `stakeholder` |
| `credential`, `credential_type` | `stake1…`, `drep1…`, `pool1…` or the committee hot credential; `key` or `script` |
| `proof` | `required_signer` or `vote` |
| `answer` | `yes`, `no`, `abstain`; for another single-choice survey the option's text |
| `latest` | `true` or `false` |
| `counted`, `excluded_reason` | section 6.3 |
| `stake_lovelace`, `stake_epoch` | live while the survey is open, the end-epoch snapshot after; the epoch it was taken at |
| `delegated_to` | for a stakeholder: the DRep ID, `always_abstain`, `always_no_confidence` or empty |
| `note`, `note_uri`, `note_hidden_by_1694io` | as above |

No file ever holds the text of a note: not a public one (its address is enough) and never a note for the DRep only, decrypted or not. A note hidden by 1694.io has no address in any file either: its address is one click from its text, and section 3.4 keeps a hidden note further away than that.

### 6.3 Exclusion reasons

From the index ([UI Build 15.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/574)), stable codes, the same in the API and the files: `replaced` (a newer response from the same credential and role), `no_proof` (no required signer or vote proves the credential), `role_not_held` (the credential did not hold the role when included), `role_lost_at_end` (it no longer held it at the end-epoch snapshot), `role_not_allowed` (the survey does not admit the role), `invalid_answer`, `after_end`, `survey_cancelled`. Being delegated to an automatic option or not delegated at all does not make a stakeholder's response invalid under CIP-179: it is counted, and `delegated_to` shows why it is not in a DRep's sentiment (the eligibility rule of spec 19, section 3; "Other respondents" in spec 20, section 7).

### 6.4 States

[`Download: preparing`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=2923cf85-b347-533c-8bdb-93b59f37bf51) (the button is pending, "It downloads when it is ready."), [`Download: could not prepare`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4c6d593-3c36-58fe-b45b-250114181514) (nothing downloaded, Try again), [`Download: no answers yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4156f7db-facb-52f0-b7c1-9d3b0969c58b) (Your answers disabled with "Nothing to download yet: you have not answered an action."; the DRep's votes still download). For the survey: [`Action review: preparing the responses file`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=755a2005-97c1-5595-9d60-06c8b5b53238), [`Action review: responses file could not be prepared`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=ef32b63d-75c3-5557-bbc2-c13215d7093b), [`Action review: no responses yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3dc98a07-2fa1-57f6-9cf0-328555c066b6). Spec 22's [`Record: not signed in`] is the refusal, unchanged.

## 7. Decisions

Taken as defaults for this design and **approved by Darlington on 7 December 2026**. They are the decisions for the build:

| # | Question | Decision |
|---|---|---|
| 1 | Who can report a note | Anyone 1694.io shows the note to; today that is the DRep it was sent to. Other delegators do not read each other's notes |
| 2 | The five reasons | Spam or advertising; Insults, threats or harassment; Someone’s personal information; Illegal content; Something else (details required) |
| 3 | A hidden note | Folded away with its reason, for everyone 1694.io shows it to; no "show anyway"; the answer keeps counting |
| 4 | Reporting a note for the DRep only | Allowed, by sharing that one note's content key with the reviewers, with a required tick. Hiding it hides it for the DRep and the author |
| 5 | The DRep's own Hide | For them only, reversible, never reported to anyone |
| 6 | Rate limits | Notes: 3 per action and 20 in all per stake credential in 24 hours. Reports: 10 per account in 24 hours. Rolling windows |
| 7 | Appeals | One per note, by the author; a different reviewer takes it when there is one |
| 8 | Reviewers | Spec 18's allow-list; a sixth queue; English only |
| 9 | Notification recipients | Section 4.2: N1 to DReps when indexed and to delegators when the survey is settled; N2 to those who have not acted; N3 or N4, never both; N5 to current delegators who answered |
| 10 | Notification settings | None for now: every notice is on. Settings come with Adder's delivery |
| 11 | Checklist marks | Yes, No, Not sure, or none; comments of up to 200 characters; saved on the device with the draft |
| 12 | Adding the checklist to the rationale | Off by default; only marked items; in the page's language |
| 13 | Where the survey download sits | The DRep's action review, until #562 draws a public results page |
| 14 | Note text in downloads | Never, for any note; the address only, and no address for a note hidden by 1694.io |

## 8. Requirements the boards cannot show

- The report and reviewer dialogs trap focus, start at the title and return focus to the link that opened them; Escape and Cancel close them except while sending. The reasons are a radio group with its question as the label; Something else makes Details required and says so.
- "Hidden by 1694.io" and "Hidden by you" are text, not only a colour or an icon; a folded note is a list item whose name is "Note hidden by 1694.io, reason: …".
- Rate-limit messages are `role="alert"` when they appear on save, and name the time in the reader's locale and time zone.
- The notification list keeps the component's semantics: a titled popover, a list, buttons named "Mark *subject* as read"; each notice's link names where it goes; the unread count is in the bell's name.
- Each checklist item is a radio group of three, labelled by the question; the citation link names the section; the count is announced politely when it changes; no colour carries meaning on its own.
- Downloads are buttons that say what they download; while preparing, the button is `aria-busy` and the result is announced; a failure is `role="alert"`.
- Texts grow up to about 40% in German and Swahili; nothing here has a width that depends on English. The reviewer's screens are English only (spec 18).
- With reduced motion, nothing animates.

These are requirements for the build tickets. None of them is tested by this design.

## 9. Coverage and evidence

### 9.1 Screen by state

Each cell names the family; every family is drawn at 375, 768, 1280 and 1536 px in light and dark.

| Screen | Default | Loading | Empty | Error | Refusal |
|---|---|---|---|---|---|
| Report a note | [`Report a note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=5d1e4369-37d6-52e3-a107-ae85ebbbf6ad) | not applicable: the dialog opens on a note already on screen; nothing loads | not applicable: a report always concerns one note | [`Report a note: could not send`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=b3ea632b-d83a-5adf-b914-49735877cd41) | [`Report a note: too many reports today`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99128be6-7fff-55c7-8e23-389b0972edb4) |
| Notes as the DRep sees them | [`Action review: note reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c31c8655-7d02-5ba7-9fe2-8b5f2fa54c5e) | not applicable: the notes list loads with the action review, spec 20 | not applicable: spec 20's Action review: no signals yet has no notes to hide | not applicable: hiding is kept in this browser and cannot fail on the server | [`Action review: a note hidden by 1694.io`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=90f9c818-1ba5-518a-88d0-43ea55f3f121) |
| The author's note | [`Signal: your note was hidden`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9362019c-85e6-54f6-bdd8-51a20b545606) | not applicable: the live actions load as in spec 21 | not applicable: there is a hidden note on this card or there is no notice | not applicable: asking for another review shows spec 21's could-not-load pattern | [`Signal: note limit for this action`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=93ed3eb8-31e3-555b-a7f5-069bc82326f6) |
| Reviewer's queue | [`Review: Notes reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0872924b-8af7-5d3a-88b3-75016adef5a9) | [`Review: Notes reported, loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0d1259bb-f83e-5d63-84f7-2f3be096cff9) | [`Review: Notes reported, nothing waiting`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c99ee6d4-8f7b-53ce-a4f3-7d7db1be575c) | [`Review: Notes reported, could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fbfbc59d-f429-5a2c-b2db-4a5de828aaa2) | [`Review: not on the list`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1edf609e-1ab1-5046-b7c8-eb3d8c021f88) |
| Reviewer's decision | [`Review: a reported note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0832ec3a-5714-511a-affa-4a8278e4471a) | not applicable: opened from the queue with its data | not applicable: a decision always concerns one note | [`Review: decision could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9f69ba50-30c0-5098-8f6f-03289c6b827e) | [`Review: not on the list`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1edf609e-1ab1-5046-b7c8-eb3d8c021f88) |
| Notifications | [`Notifications: delegator`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4b58d73b-b907-5e5d-b644-15abb829872e) | [`Notifications: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=87ca79ae-84b4-5a21-a70f-ac83803a200d) | [`Notifications: all caught up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4ba35ba-acf6-5349-8c20-8870d3bce2e7) | [`Notifications: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99fbda49-fc34-5a02-a652-cd77626b9e1b) | [`Notifications: signed out`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8e594f17-a582-57d4-8498-6aab7ce48bb8) |
| Constitutionality checklist | [`Rationale: with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a13789f9-8236-5e45-97d2-73fd903570e4) | [`Checklist: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=d2ebef0e-0969-54cc-8e98-e8d73f8c1a83) | [`Checklist: nothing marked yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8942821d-c518-5cc2-be06-a8be430fd369) | [`Checklist: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3b0ecc8a-425e-59ee-8583-ed6c2ea8848f) | [`Checklist: action closed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bc03c462-b5f7-5c73-8f9c-5b9b3644accf) |
| Your record downloads | [`Record: downloads`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fff7deae-5956-52a6-bee0-70d12632046c) | [`Download: preparing`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=2923cf85-b347-533c-8bdb-93b59f37bf51) | [`Download: no answers yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4156f7db-facb-52f0-b7c1-9d3b0969c58b) | [`Download: could not prepare`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4c6d593-3c36-58fe-b45b-250114181514) | not applicable: spec 22's Record: not signed in, unchanged; the downloads are on the record |
| Survey responses download | [`Action review: survey responses`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=32f52047-6692-5ed0-91fc-1cf362626d51) | [`Action review: preparing the responses file`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=755a2005-97c1-5595-9d60-06c8b5b53238) | [`Action review: no responses yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3dc98a07-2fa1-57f6-9cf0-328555c066b6) | [`Action review: responses file could not be prepared`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=ef32b63d-75c3-5557-bbc2-c13215d7093b) | not applicable: the responses are public; anyone may download them |

### 9.2 Languages

The default of each public screen (`Report a note`, `Signal: your note was hidden`, `Notifications: delegator`, `Rationale: with the checklist`, `Record: downloads`) at 1280 and 375 px light in German, Japanese, Swahili, Vietnamese and Chinese: 50 boards. The new words were machine translated with the repository glossaries and are not reviewed by native speakers. The reviewer's screens are English only (spec 18, decision 12.13).

### 9.3 Every family

**Moderation, the DRep and the author** (12): [`Report a note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=5d1e4369-37d6-52e3-a107-ae85ebbbf6ad), [`Report a note for you only`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=340f4ec1-a751-5e2b-b267-5c6d5d504aea), [`Report a note: could not send`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=b3ea632b-d83a-5adf-b914-49735877cd41), [`Report a note: too many reports today`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99128be6-7fff-55c7-8e23-389b0972edb4), [`Action review: note reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c31c8655-7d02-5ba7-9fe2-8b5f2fa54c5e), [`Action review: a note for you only, reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1579d14e-314a-5699-9a9e-3f8a1206e2f8), [`Action review: notes hidden by you`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3ecc0257-a500-5fd4-b130-8de6785de5ad), [`Action review: a note hidden by 1694.io`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=90f9c818-1ba5-518a-88d0-43ea55f3f121), [`Signal: your note was hidden`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9362019c-85e6-54f6-bdd8-51a20b545606), [`Signal: another review asked for`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bbf032a7-79e7-5652-a25a-0fe79d3b4ed1), [`Signal: note limit for this action`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=93ed3eb8-31e3-555b-a7f5-069bc82326f6), [`Signal: daily note limit`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=934fd887-e549-587c-92d1-b3b981a1d1cc).

**Moderation, the reviewer (English only)** (10): [`Review: Notes reported`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0872924b-8af7-5d3a-88b3-75016adef5a9), [`Review: Notes reported, loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0d1259bb-f83e-5d63-84f7-2f3be096cff9), [`Review: Notes reported, nothing waiting`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=c99ee6d4-8f7b-53ce-a4f3-7d7db1be575c), [`Review: Notes reported, could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fbfbc59d-f429-5a2c-b2db-4a5de828aaa2), [`Review: not on the list`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=1edf609e-1ab1-5046-b7c8-eb3d8c021f88), [`Review: a reported note`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=0832ec3a-5714-511a-affa-4a8278e4471a), [`Review: a note shared by its DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8bfa851c-263b-5e3d-895e-c26816246c89), [`Review: an appeal`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3de1ef7a-39d6-5e40-9130-5b508e4c608a), [`Review: decision could not be saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=9f69ba50-30c0-5098-8f6f-03289c6b827e), [`Review: Notes reported, decision saved`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=dca6d67c-65c5-501b-bfe7-ca1537d804bf).

**Notifications** (8): [`Notifications: delegator`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4b58d73b-b907-5e5d-b644-15abb829872e), [`Notifications: DRep`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fad947de-9f15-561a-88cb-1a2f35200440), [`Notifications: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=87ca79ae-84b4-5a21-a70f-ac83803a200d), [`Notifications: all caught up`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4ba35ba-acf6-5349-8c20-8870d3bce2e7), [`Notifications: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=99fbda49-fc34-5a02-a652-cd77626b9e1b), [`Notifications: signed out`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8e594f17-a582-57d4-8498-6aab7ce48bb8), [`Notifications: delegator, scrolled to the end`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a5448e0a-0418-51f1-b33e-b9cc3fb63ec6), [`Notifications: DRep, scrolled to the end`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a57aae3e-eb63-5241-9dd4-9ad6f18c0cc4).

**The constitutionality checklist** (8): [`Rationale: with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=a13789f9-8236-5e45-97d2-73fd903570e4), [`Checklist: nothing marked yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=8942821d-c518-5cc2-be06-a8be430fd369), [`Checklist: loading`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=d2ebef0e-0969-54cc-8e98-e8d73f8c1a83), [`Checklist: could not load`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3b0ecc8a-425e-59ee-8583-ed6c2ea8848f), [`Checklist: comment too long`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=92832f98-85c1-5e15-b5fa-79814f23c07a), [`Checklist: a protocol parameter change`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=f7f4c2d2-8982-5a46-adfe-87df36084702), [`Checklist: action closed`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=bc03c462-b5f7-5c73-8f9c-5b9b3644accf), [`Rationale: review, with the checklist`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e0acee62-b16d-577b-b37f-dc28160a3d8e).

**Downloads** (8): [`Record: downloads`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=fff7deae-5956-52a6-bee0-70d12632046c), [`Download: preparing`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=2923cf85-b347-533c-8bdb-93b59f37bf51), [`Download: could not prepare`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=e4c6d593-3c36-58fe-b45b-250114181514), [`Download: no answers yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=4156f7db-facb-52f0-b7c1-9d3b0969c58b), [`Action review: survey responses`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=32f52047-6692-5ed0-91fc-1cf362626d51), [`Action review: preparing the responses file`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=755a2005-97c1-5595-9d60-06c8b5b53238), [`Action review: responses file could not be prepared`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=ef32b63d-75c3-5557-bbc2-c13215d7093b), [`Action review: no responses yet`](https://penpot.2lovelaces.io/#/workspace?team-id=d80f2735-27cc-8194-8008-648e6a3bb597&file-id=99b60ddb-ec88-812e-8009-0e286fefda67&page-id=0f4ce17c-3081-51e4-9d85-1686a5623c9d&board-id=3dc98a07-2fa1-57f6-9cf0-328555c066b6).

### 9.4 Checks

| Layer | What | How | Result |
|---|---|---|---|
| Structure | Twelve checks: states per screen (S1), every family at 4 widths and 2 themes (S2), languages and English-only reviewer screens (S3), the report (S4), hidden notes (S5), rate limits (S6), the reviewer (S7), one notice per trigger (S8), the checklist without a verdict (S9), downloads (S10), links (S11), header and design note (S12) | [`checks/voting_center_support_boards.py`](checks/voting_center_support_boards.py) on the read-back of revision 94 (18 unit tests) | **pass**: S1 pass, S2 pass, S3 pass, S4 pass, S5 pass, S6 pass, S7 pass, S8 pass, S9 pass, S10 pass, S11 pass, S12 pass; 418 boards, 658 links |
| Write | Every planned object on the page, in order | Read-back after the add-only writer | **pass**: 418 boards, 71,477 objects, 0 missing, 0 extra, order equal, 658 links, 7 flows |
| Geometry and contrast | Layers inside their board, the text pairs of a dialog or popover not overlapping, every text against the layers under it, 4.5:1 or 3:1 from 24 px | `geometry_audit.py` of the lido-design checks on the build | **pass**: 142,780 checks, 0 failed. Not a WCAG conformance claim |
| Text fit, estimated | Every text wrapped with the fonts’ metrics against its box | `audit.py` | **pass** for this design’s texts: 34,778 texts. 68 footers at 768 px carry the cloned line whose box is 1 px short of the estimate (59 for 60 px), as in specs 21 and 22 |
| Text fit, rendered | Every text block measured in Penpot’s own renderer | Headless render of all 418 boards through `render.html` | **pass**: 418 boards, 34,778 text blocks, 0 outside their box, 0 page errors |
| Visual | Hierarchy, spacing, truncation, themes | Penpot renders of 31 of the 418 boards were looked at in sheets: the report at 1280 light, for you only at 375 dark, too many reports at 768 light and in Vietnamese at 375; the hidden note at 768 dark; notes hidden by you at 1536 light; the author’s card at 375 light and in Chinese at 1280; the note limit at 1280 dark; the queue at 1536 dark; the reported note at 1280 light, the shared note at 375 dark, the appeal at 768 light; notifications at 1280 dark, 375 light and in German at 375, the DRep’s scrolled to the end at 1536 light, caught up at 768 dark; the checklist at 1280 light, 375 dark, in Japanese at 1280, its comment too long at 768 light and closed at 768 dark; the review with the checklist at 1536 dark; downloads at 1280 dark, in Swahili at 375 and could not prepare at 375 light; the survey download at 1536 light. Rough local previews of about 40 more were looked at while drawing. The other boards were checked by the layers above only | findings in 9.5 |
| Prototype behaviour | Journeys clicked through | | **not run** |
| Accessibility in use | Keyboard, focus, screen reader | | **not run** (requirements in section 8) |

Evidence: [`evidence/572-voting-center-support.json`](evidence/572-voting-center-support.json); the generator, manifest and plan ([Files](https://qm.2lovelaces.io/files?file=2a066551719349bfb8a6709540c3cc71)); the native renders ([Files](https://qm.2lovelaces.io/files?file=392aed4d9f4d4c3fa9f17e1c47af9a22)).

### 9.5 What the renders found, and the fix

| # | Found | Severity | Fix | Rechecked |
|---|---|---|---|---|
| 1 | Notifications: the cloned header already carries an unread count on the bell, and a second count was drawn over it | medium | The header's own count is set to the number of unread notices, and removed while loading, on error, when caught up and when signed out | Previews; native renders; check S8 |
| 2 | Notifications at 375 and 768 px show two or three notices, so most triggers were not drawn at those widths | high | The popover is as tall as the space under the bell, as the component's `--available-height` makes it, and each list has a board scrolled to its end that continues where the first stops | Check S8 at every width |
| 3 | Swahili: "Mark as read" left 76 px for the time line, which ran into the next notice | medium | When less than 140 px remain, the button goes under the time line | Geometry pass |
| 4 | Checklist at 375 px: a citation with two parts ran 69 px out of the board | medium | Each part is its own link line when the whole does not fit | Geometry pass |
| 5 | Reviewer's decision: "Reason shown: Someone’s personal information" was cut inside the select | medium | "Reason shown" is a label above the select | Text-fit estimate; native renders |
| 6 | Japanese (and the other languages): the checklist's Yes and No took the vote words of the catalogs (賛成 and 反対, for and against) | high | The marks have their own words per language (はい, いいえ, わからない; Ja, Nein, Unsicher; …) | Native render of the Japanese board |
| 7 | Reviewer's note page: the title was "Review" and the breadcrumb ended in "Report" | low | The title is "A reported note" or "An appeal", under Home / Review / Notes reported | Previews; native renders |
| 8 | A list cut by its height left an empty band above Mark all read | low | The list ends at its last whole notice, with a scroll bar | Previews; native renders |

Open, not fixed in this pass:

| # | Finding | Severity |
|---|---|---|
| A | A few texts are estimated a line taller than they render (the quoted note on the reviewer's page at 1280 px, the first paragraph of "What this does", one Japanese checklist item), so a blank line sits under them | low |
| B | The delegator's seventh notice, "Your note was hidden" (M1), is specified but falls below both list boards; its words are drawn in section 3.9 and on the author's card | low |
| C | The header and footer of the language boards are in English | by design here; the shell's languages are spec 03's |
| D | 68 footers at 768 px carry the cloned line whose box is 1 px short of the estimate | pre-existing, as in specs 21 and 22 |

### 9.6 Not verified

- No prototype journey was executed: the links are checked to exist and to point at boards, not clicked through.
- Keyboard order, focus, screen-reader output and reduced motion are requirements (section 8), not tested.
- Contrast is computed from flat colours of text on its background on the boards; it is not a WCAG conformance claim.
- The translations are not reviewed by native speakers.
- The figures, notes, reports and times are invented; no query was run against the index.
- Sharing a note's content key (section 3.3) is a design; it has not been tried against the sealed-note format of UI Build 15.6.
- Nothing is built, so there is no parity to compare.

## 10. Build tickets checked against the boards

| Ticket | Matches | Design moved or added |
|---|---|---|
| [UI Build 15.13 (#586)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/586) moderation | Report a public note, a reviewer's queue, hide with a reason shown as "Hidden by 1694.io", display only; the DRep's own hide and report for notes for them only; a rate limit per credential | The queue is a sixth queue of spec 18 at `/review/notes`, behind its allow-list, English only, not-found for anyone else; five reasons; one report per note per account; Keep or Hide and the exact words of section 3.9; one appeal per note; the DRep's own Hide (server for public notes, browser for notes for them only); a note for the DRep only is reported by sharing its one content key (needs the envelope of [UI Build 15.6, #579](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/579)); limits 3 notes per action and 20 in all per credential in 24 hours, 10 reports per account, with codes `NOTE_LIMIT_ACTION`, `NOTE_LIMIT_DAY`, `REPORT_LIMIT_DAY` and `retryAt`; the two moderation notices go through #587 |
| [UI Build 15.14 (#587)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/587) notifications | The six triggers, the existing service and list, the trigger logic in one place that takes chain events | Recipients and the exact event per trigger (section 4.2): a new action reaches DReps when indexed and delegators when its survey is settled; "voted against your answer" replaces "voted", never both; a dedupe key per notice, role and recipient; titles, names and replies escaped for Markdown in messages; two moderation notices; one link per notice, time and epoch; the caught-up line |
| [UI Build 15.20 (#593)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/593) checklist | A list per action type from a versioned data file citing the Constitution; saved with the draft; can be added to the rationale; no verdict | Each item is marked Yes, No or Not sure (or left), not ticked; comments up to 200 characters; the seven lists of section 5.2 for the Constitution in force since epoch 609; "Add the checklist to my rationale" off by default with the exact text of section 5.4; nothing leaves the device; a line when the Constitution changes; the states of section 5.5 |
| [UI Build 15.21 (#594)](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/594) downloads | Three CSV files, the survey's with role, credential, counted or excluded and the reason; never a decrypted note | Where they are (a card on Your record; a link in the DRep's action review); the file names and columns of section 6.2; no note text at all, public or not, and no address for a hidden note; text cells guarded against spreadsheet formulas; the survey file cached and streamed; the exclusion codes of section 6.3; the states of section 6.4 |

## 11. Acceptance criteria for the build

1. A DRep can report any note they are shown, with one of five reasons; a note for them only is reported only with the tick that shares its content key; one report per note per account; the reporter is told the outcome.
2. A hidden note is folded away with "Hidden by 1694.io" and its reason everywhere 1694.io shows it; the API returns its text to reviewers only, and no download carries its address; its response is still returned and counted in every figure.
3. The DRep's own Hide folds a note away for them only and can be undone.
4. The author sees their hidden note with its reason, that it stays on IPFS and on chain and that the answer counts, and can ask for one more review.
5. Notes over 3 per action or 20 in all per stake credential in 24 hours, and reports over 10 per account in 24 hours, are refused with `429`, a stable code and `retryAt`, and the screens say what still works and when the limit lifts.
6. `/review/notes` lists open reports and appeals oldest first for an allow-listed account and is a not-found page and a `404` for anyone else; Keep and Hide write exactly section 3.9.
7. Each trigger of section 4.2 writes one notice per recipient from the event named; reprocessing an event writes no second notice (one test per trigger); N3 and N4 are never both written for one vote; an account that is both a DRep and a delegator gets both N1 notices and both N2 notices.
8. Notices appear in the existing list with one link each, the time and the epoch; the bell counts the unread ones; an action title or reply holding Markdown (a link, an image) shows as plain text.
9. The checklist shows the common items and the type's items of the versioned data file, each with its citation link; marks and comments survive reopening the draft; nothing about it is sent to the server; no verdict is shown.
10. With "Add the checklist to my rationale" ticked, the reviewed text and the CIP-100 file end with the section 5.4 text; unticked, they do not change.
11. The three CSV files have the names and columns of section 6.2, escape commas, quotes and line breaks, write a text cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return with a leading `'`, and never contain note text or a hidden note's address; a survey export matches the index for a fixture.
12. Every screen has its loading, empty, error and refusal state as drawn, at 375, 768, 1280 and 1536 px in both themes; the public strings are in the six catalogs.
