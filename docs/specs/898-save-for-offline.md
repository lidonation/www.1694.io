# Save chosen proposals and DReps for offline (#898)

Part of the "Progressive web app" milestone. It follows the [rules for data kept offline](896-offline-data-rules.md) and builds on [visited pages](897-visited-pages-offline.md). Drafts are #899.

A person presses "Save for offline" on a proposal or DRep before losing connection. `/saved` lists what they chose, with the time of each copy, "Update" and "Remove".

## Requirements

| ID  | Requirement                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------- |
| R1  | Proposal and DRep pages have a "Save for offline" control                                               |
| R2  | It saves every part of the page, also parts nobody has scrolled to or opened                            |
| R3  | It reports success only when every part is stored. If one fails, it says so and offers to try again     |
| R4  | One list shows each item with its saved time, "Update" and "Remove", and opens without a connection     |
| R5  | Chosen items do not count towards the 50 visited pages, but follow the same ages and the same list      |
| R6  | Full, disabled and cleared storage each have a message, and an item whose data is gone is never "saved" |
| R7  | Copy exists in all six languages                                                                        |

## What is saved

| Item     | Pages                                                 | Answers                                                                                                        |
| -------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Proposal | The proposal                                          | Freshness of an open cycle, Catalyst record, poll tally, budget ballot with every page of voters, award rounds |
| DRep     | The Profile tab, and the Votes tab with all its pages | The DRep, profile text, participation, rationale rate, budget ballots                                          |

- `frontend/src/lib/offline/saveItem.ts` names these parts. It uses the same query definitions as the page, so a key cannot differ. A query that is not on the list is refused.
- Each item also keeps the list page in its language. In another language, `/saved` opens that one when there is no connection.
- Timeline, Delegators, Notes and comments stay refused by [#896](896-offline-data-rules.md). They open Profile, or say "Needs a connection".
- A `404` or `410` means that there is no such part, for example a proposal without a poll. Any other error fails the item.
- **Rationales are the exception.** They come from their authors' own websites, and many of those are gone for good. The API answers `502` for both a dead file and a slow one. One lost file would otherwise block a DRep for ever, so the item is saved and says that some rationales are missing.
- One item is one page in one language. Languages share answers, so removing one keeps what another needs.

## How it is saved

1. The page asks the service worker to `keep` each address and waits for the outcome. The worker saves it like a visited page (cookie-free, whole, of its own release), but always reads it anew.
2. The page reads and stores each answer, four at a time. The first failure stops the rest.
3. It checks that every page, build file and answer is there, and only then adds the item to the list.

The list is one value, `chosen`, in the `state` store of the existing database. A new store would need a new database version, which an older worker could not open. The worker reads the same value to leave chosen pages out of the limit. Pages of an item that is not on the list yet carry a mark, which leaves them out for an hour.

The time shown is that of the **oldest** part. A failed update keeps the earlier copy and its time.

## When a copy is gone

An item is checked part by part each time it is shown. If a part is missing, it reads "no longer on this device".

- **A release** drops all copies (#896). What was chosen is read again at the next visit with a connection, five seconds after loading, in one tab. The same happens after a copy expired or the browser deleted it. An item removed meanwhile stays removed.
- **The browser cleared the site's data**, with the list. A mark in `localStorage`, which many browsers leave, lets `/saved` say so instead of "Nothing saved yet".
- **Signing out or changing account** wipes chosen items with the rest.
- "Remove everything" also deletes visited pages. It does not sign anyone out and keeps drafts.

Pressing the button also asks the browser not to delete the site's data when space runs low (`navigator.storage.persist()`). Firefox may ask the person.

## Limits kept

- After a release, someone who opens the site for the first time without a connection has lost the copies: they are read again only online.
- A DRep's Votes tab shows five votes a page, so saving a DRep with 110 votes renders about 24 pages, one after another. The button counts them.
- Votes filters do not work without a connection.
- An address with other parameters, such as `?group=`, is not the saved one. The list links to the saved one.

## Test cases

| Requirement  | Test                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| R1 to R4, R6 | `frontend/src/tests/components/offline/SavedItems.test.tsx`                                                                  |
| R5, R6       | `frontend/src/tests/lib/savedPages.test.ts`                                                                                  |
| R4           | `frontend/src/tests/lib/offlinePage.test.ts`                                                                                 |
| R7           | `frontend/src/tests/components/offline/SavedItems.test.tsx`, the catalog tests                                               |
| R1 to R4, R6 | `pnpm test:saved-items-browser`: real Chrome against a production build. Like `test:saved-pages-browser`, it is not a CI job |
