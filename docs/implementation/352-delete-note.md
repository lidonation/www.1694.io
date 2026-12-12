# #352 Delete note implementation

Started at 2026-12-02T10:27:24Z. Target: release/2.0.0 (9123f5da at checkout; rebased onto 10a6e1a5 after dependencies merged).

## Sources and scope

Read #352 and all 19 comments, its six linked issues and non-system comments (#242, #341, #346, #351, #354, #355), AGENTS.md, CLAUDE.md, CONTRIBUTING.md, root/frontend READMEs, CI, release stack decisions and spec 08 (Delete, modal, accessibility and acceptance). No epic/parent or attachments reported by REST. The referenced .claude constitution/specs are absent, as is .spec; the merged docs/specs/ui-ux specification is authoritative. Bounded hidden/ignored/workspace discovery found no additional project guidance. #341 and #346 are merged. #351 (!773) was open at checkout. #350/!772 and #351/!773 merged during this run; rebased onto their merged code rather than importing another branch. The final implementation uses NoteComposer and its useNoteDraft.clear queue flush, not the superseded legacy edit form. Translation and real-wallet Preview/screen-reader certification remain #354/#355. Penpot get-file timed out; no live design parity claimed. Impeccable skill unavailable.

## Locked contract / slices

1. `deleteNote(noteId, generation)` sends credentialed DELETE /notes/:id only for the captured current session, accepts only 204, never parses an empty response, rejects stale completion. No request on opening/dismissing the UI.
2. Shared owner-only `DeleteNote` accepts stored title, responseCount and DRep id. Cancel starts focused; UI SDK owns dismissal/focus; pending blocks duplicate confirmation and dismissal. Failure is retryable without losing data.
3. Success clears only the captured account's edit draft, writes an account-scoped deletion receipt and returns to the owner's Notes tab. Card success removes the note/counts immediately and refreshes authoritative data. Detail/Edit navigate to the tab, never focus the banner.
4. Unit/API, integration and browser evidence; English message file, design tokens, changelog, inline review, one MR.

## Requirements

| ID | Contract |
| --- | --- |
| R1 | Owner card, Manage and Edit open a dialog only; visitors/nonowners see no control. |
| R2 | Permanent warning names stored title, actual response count (omit zero), reactions and unchanged on-chain rationale. |
| R3 | Cancel, close and Escape send nothing, preserve content, trap focus and restore invoker; safe initial focus. |
| R4 | Explicit confirmation sends one DELETE; pending prevents duplicates/Escape; guarded against session changes. |
| R5 | Success returns to owner Notes with polite title banner, removed note and reduced count/chips; old address unavailable. |
| R6 | Successful deletion clears only that account/note's device edit draft. |
| R7 | Failure leaves data visible and offers Try again/Cancel. |
| R8 | UI SDK, tokens, English message files; responsive light/dark keyboard/reflow. |

## Impact

GitNexus query and upstream impact attempted for NoteOwnerActions, NoteList, NotesReader and NoteDetail: target missing, UNKNOWN (not a graph pass). Source call sites limit impact to Notes list, detail management and existing edit form. No backend/schema change needed. Must repeat detect_changes before commits.

## Decisions

Retain release-train 2.0.0 version; add a changelog entry. No remote CI triggering/watching, merge or deployment. Use non-closing Related to reference; native closing safety/read-back checked before delivery. No new UI framework or hand-rolled focus trap. UI SDK requirement takes precedence over modern-web-guidance native-dialog preference; library manages the overlay mechanics.

## Integration and review notes

The merged Edit implementation adds owner controls for different contexts. Delete is in the card and Manage panel, not the phone's Edit-only header or Change audience link. Stored title and recursively counted response tree come from the server, not unsaved editor fields. Reuse noteEdit.responseCount rather than another counter. Deletion in an editor uses the draft hook's queue flush before clearing IndexedDB. Card/detail cleanup uses the scoped noteDraft API; account, network, DRep, note and profile drafts are isolated. A refused device store produces a separate success warning, never a false claim that the deleted note is still visible.

The UI SDK strict test caught a real editor integration error: the dialog was initially composed inside the form. It now uses the SDK's container property (body, guarded for SSR), not a hand-written portal or focus trap. Agent denial and approval are tested. Global Notes remains passive, as it was before #352.

Initial Cypress fixture failures were safety-guard and fixture-audience errors, not application failures. Pass-through is limited to explicit endpoints on a verified loopback fixture host. A fixture-only header distinguishes owner browser reads from anonymous server reads; API authorization is independently covered by the existing PostgreSQL/HTTP deletion suite. No deployed service or wallet was used.


## Verification method

- Node 26.13.1 and pnpm 12.21.0, installed locally for this isolated run.
- Frontend full Vitest: 2,900 passing tests, 0 skipped. Use `pnpm test --maxWorkers=3`; bounded concurrency avoids competing with the production browser build.
- Backend 1,353 and queue 279 passing SQL/unit tests, production builds green on the pre-refresh base; rerun final server regression results recorded in the handoff. Disposable PostgreSQL only. Existing `note-delete.sql.spec.ts`: 23 HTTP/SQL tests, including authorization, transactionality, response/reaction/files and unavailable old address.
- `pnpm test:note-delete-browser`: production build, real routes with a loopback fixture API, 9 no-retry journeys. Card confirmation at 375/768/1280 light/dark; Manage and Edit success; failure/retry/pending Escape; old URL unavailable; scoped IndexedDB removal. Limited axe serious/critical scans, not screen-reader certification.
- `pnpm format`, `pnpm lint`, `pnpm typecheck`; no new touched-file warnings. Release-existing warnings remain outside changed files.
- Inline /lido-pr: OCR 1.13.13 selects 16 reviewable and 8 excluded test files. All 24 reviewed; none skipped. Fixed nested conditionals, reused profileTabPath and the existing recursive response counter, and truthfully separated a storage cleanup warning from server deletion failure. GitNexus detect_changes reports no changes against its different checkout; not accepted as verification of this isolated branch. Source diff and call-site review used instead.
- Full live Penpot parity, real-wallet Preview and VoiceOver/NVDA checks are not claimed. Remote CI is not checked. No merge or deployment.


Final browser review caught an Escape interaction that jsdom could not: the shared IconButton opens a tooltip on focus, and that top layer consumed Escape after Tab from Cancel. The close control now composes a named SDK Button with the shared Icon directly, preserving the 40px close target without a nested tooltip. Retained browser journey Tabs from Cancel and then presses Escape, asserting closure and focus return. No SDK internals or Escape listener were patched.
