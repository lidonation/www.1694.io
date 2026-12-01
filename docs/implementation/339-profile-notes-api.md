# DRep Notes list API (#339)

## Contract

`GET /notes/drep/:id` takes the local numeric profile ID (the same ID as
`GET /dreps/:id/drep`). All identity comes from the optional session cookie.
Unknown query/body identity fields are ignored. Responses are `private, no-store`
and vary on `Cookie`.

- `cursor`: the last card's ID, returned as `nextCursor`; omit on first request.
  Cards sort by creation time descending, then numeric ID descending. Ten cards
  are returned, with `nextCursor: null` at the end. The cursor anchor must itself
  be currently visible and on this profile. Deleted, hidden, foreign and unknown
  anchors all return an empty page, never privileged data.
- `sharing`: a repeated query key (`sharing=everyone&sharing=myself`), honoured
  only for the owner. Omission selects all; `sharing=` selects none. Other readers
  get their normal unfiltered audience regardless of these values.
- `total` and `numbers.total` are the entire readable audience; `filteredTotal`
  is the owner-filtered count used for “Showing … of …”. `sharingCounts` is
  `{ everyone, delegators, myself }` for the owner and `null` for everyone else.
- `numbers` is identical across pages/filters: six UTC calendar-month buckets
  (`YYYY-MM`, oldest first), four note-only reaction counts, response count with
  recursive replies, number of notes with responses, and up to four tags.
  Blank normalized tags are omitted; each tag counts each note once. Tags group
  after whitespace trimming/collapse and case folding, ordered by note count then
  normalized alphabetical key. The displayed form is from the earliest currently
  visible saved note, breaking creation-time ties by ID and then tag position.
  The legacy tag array has no separate edit-history timestamps.
- Each card has `id`, `title`, a plain `excerpt` (up to 320 UTF-16 code units,
  never ending on half of an emoji), UTC `createdAt`/`updatedAt` in the
  millisecond ISO form of `Date#toISOString()`, `sharing`, `tags`, `fileCount`, `linkCount`, four
  `reactions` counts, and `responseCount`. No full body, voter lists, response
  bodies, attachment addresses or session stake key are sent. Render excerpts as
  text, not HTML. Both legacy HTML and Markdown are supported. `editedAt`
  is the actual edit time in the same ISO format, or `null`.
- `reader` is `anonymous`, `non-delegator`, `delegator`, `owner`, or
  `unchecked` (signed in but the live delegation check failed). The API
  derives it from the same session and profile used for filtering; it never
  depends on whether any restricted notes exist. Owners remain owners if
  delegation cannot be checked.
- `numbers.reactionCount` totals the four reaction kinds and
  `numbers.averageResponses` is responses per readable note (zero for an
  empty audience). Clients can format this to one decimal without counting
  the cards they happen to have loaded.

For a profile URL with `page=n`, fetch and append up to n cursor pages, stopping
at `nextCursor: null`. A value beyond the end keeps the full accumulated list.
The owner's rationale chooser uses this same loop to obtain every owned note,
including `myself`; there is no separate privileged/unbounded route. Restart at
the first page when the reader or filters change. If a cursor anchor disappears,
restart rather than treating that empty continuation as a complete saved list.

## Policy, counts and freshness

The shared #338 predicate is applied before pagination and all aggregates. Only
the ten card bodies are hydrated, never the entire note/reaction/response graph.
One SQL statement provides a consistent snapshot for cards, counts and figures.
Soft-deleted notes, reactions, files and response subtrees are excluded.

`updatedAt` is the ISO time of successful live delegation/ownership resolution
for this request, not the freshness of public notes. Signed-out requests and
failed checks return `null`; `delegationCheckFailed` distinguishes a failed check
from a complete public result. `epoch` and `chainEpoch` are explicitly `null`:
the live account source does not supply them. No snapshot epoch is invented.
Unknown profile IDs and profiles with no readable notes return the same empty
shape; no field confirms restricted notes exist.

## Verification and rollout

Use Node 26.13.1 and pnpm 12.21.0. Run backend `pnpm typecheck`, `pnpm lint`,
`pnpm build`, `pnpm build:prod` and `pnpm test --maxWorkers=6`.
Set `METRICS_TEST_DATABASE_URL` to a disposable local PostgreSQL database to include
all SQL unit suites. Set `NOTES_TEST_DATABASE_URL` to a disposable local PostgreSQL
database and run `pnpm test:e2e test/profile-notes.e2e-spec.ts test/note-access.e2e-spec.ts`.
The suites use connection-local temporary fixtures; never use Preview/production.
The new suite exercises real HTTP, JWT cookies and PostgreSQL, without live
wallets or network calls.

No migration, secret, environment variable or deployment change. The existing
manual `app-preview` and `production` jobs remain human-controlled on their
configured branches. Notes tab/chooser integration remains #345/#335, real
Preview and wallet acceptance #355. This change does not deploy anything.
