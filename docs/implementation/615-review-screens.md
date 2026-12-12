# Reviewer screens to spec 18 (#615)

Implemented for review, not deployed. Source: [work item 615](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/615) and [spec 18](../specs/ui-ux/18-review.md), sections 3, 4, 5, 8, 10 and 12, read against the Penpot file `1694.io — 32 Review (optimized)` at revision 98. The API is #614's.

## What a reviewer gets

- **Review** in the wallet menu and the mobile account section, with "`<n>` waiting" and "Only accounts on the reviewers’ list see this.", only when `GET /entity-review/queues` answers 200 for the session. A 404 or any failure shows nothing. The count is asked again on sign-in, sign-out and a changed account (the query is keyed by the session).
- **One review area** for every `/review` address. It asks the counts call first: a 404 is the site's not-found page (HTTP 200, decision 16), signed in or not, before any reviewer part is drawn. `/review` opens the first queue with something waiting, else Claims. `/entity-review/changes` redirects permanently to `/review/changes`.
- **Layout.** From 1024 px, the 240 px column "Waiting for you" lists the queues: each link's name carries its count ("Claims, 4 waiting"), the selected one has `aria-current`, the raised surface and the 3 px `action.primary` bar. Then "Look up" › Entities under a rule. Below 1024 px, "Choose a queue" lists the same six. Tables become one card per item. Breadcrumbs: Home / Review / Queue / item, without Home on a phone. Titles: `<Queue> · Review · 1694.io` from the server; `<Item title> · Review · 1694.io` set in the browser once the item is read.
- **Shared compositions** (`frontend/src/components/review`): the queue table (the first cell's link covers the row, so each row is one tab stop), the item layout (reading on the left, the panel on the right, "Go to your decision" on a phone), and the decision panel in spec 18's order: alert, state badge, choices as a radio group ("Your decision"), the reason, **What this writes**, Save and Cancel. Once decided, the panel is the read-only "Decision", with a link to the next item. Plutus scripts, Ties and Entities reuse these.
- **What this writes** shows the exact Record entry and the exact words each person is told, built in `frontend/src/lib/reviewCopy.ts` from the choice and the reason as typed, without its leading and trailing spaces, which is also how it is sent. Its tests compare the words with the API's English messages (`backend/src/entity-messages/entity-message-copy.ts`) and the entries with `entityRecord.templates`, so a change on either side fails the build.
- **Claims, Disputes, Changes waiting**, each in the eight states of section 5, plus the email-not-confirmed claim (Approve disabled), the already-managed warning and its Approve wording, Start review as one button, and closing a dispute with or without a change. Changes waiting has one item per entity, at `/review/changes/<slug>`. Each change is a card with "Now on the profile" beside "Asked for", the logo's type, pixels, size and the rights statement, and the domain warning. All decisions are saved in one request.
- **Addresses**: `frontend/src/lib/reviewRoutes.ts` holds the sections, the sections with item pages and `reviewPath()`; the request proxy (`i18n/bareRoutes.ts`), the route parser and the screens share it.
- **English only** (decision 13): the reviewer's words live in `reviewCopy.ts`; the `entityReview` namespace has left all six catalogs.

## Decisions

Asked in the question window, answered by Darlington on 6 December 2026 unless marked as a default.

1. Changes waiting items are addressed by entity slug, found by reading the queue 100 at a time; the API has no one-entity read.
2. A logo's type, pixels and size are measured in the reviewer's browser from the file it already loads (`fetch` with the session, then `Image.decode`). If that fails the line says so.
3. "Asked by" is "A manager": the API does not say which manager asked.
4. Start review writes "Nothing." in the Record; the board's dispute sentence there was a slip.
5. "Next claim" (and next dispute, next entity) is the oldest other item still waiting in the same queue, else "Back to the queue".
6. The one-change route `POST /entity-review/details/:id/decide` is removed here, with the per-change list helpers.
7. Plutus scripts, Ties and Entities show in the column now, without counts, each with a plain panel that lists nothing and decides nothing until #521, #619 and #618 build them. The dispute's "Open `<entity>` in Entities" opens `/review/entities/<slug>`, which says the same (default for the follow-up question; no answer).
8. The queue's name is the page's h1 (spec 18 section 4 calls it h2; a page needs one h1).
9. No choice is preselected; "What this writes" says "Choose a decision to see what it writes." until there is one.
10. Times show "UTC" ("Confirmed 3 Dec 2026, 11:42 UTC"): the server's time, not the reviewer's.
11. The already-managed warning names how many accounts manage the profile, not since when: the API does not send the first approval's date.
12. The empty Claims panel says claims appear "when someone sends one from a profile", not "when the claimant has confirmed the email address": unconfirmed claims are listed (decision 4).
13. Cancel returns to the queue without saving.
14. The account menu item also goes in the mobile account section, as the ticket says. Spec 18 section 12's "nothing in … the mobile menu" is read as the navigation, not the account section.

## Known gaps

- The API writes `{date}` into people's messages as `2026-12-05`; "What this writes" follows the boards' "5 December 2026". The words are otherwise the same. The email layout is #495's.
- `RadioGroup` and `Breadcrumbs` gained an optional description and an optional phone-hidden item. These are additions to existing library parts, not new components.
- Not checked here: spoken screen-reader output, Safari and Firefox, real allow-listed sessions on Preview (#524).
