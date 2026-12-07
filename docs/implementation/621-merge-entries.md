# Merge two entries of the same organisation (#621)

Target: `release/2.0.0`. Sources: #621 and linked #612, #613, #616, #617, #622;
spec 18 sections 6, 6.1, 8, 11, 13 (criterion 7) and decision 11; spec 17
section 4 (a merge redirects the slug that goes); AGENTS.md, CLAUDE.md,
`docs/entity-claims-api.md`. GitNexus does not resolve callers in the entity
code (no edges for the services or SQL constants changed here); callers were
checked by hand.

- R1 `GET /entity-review/entities/:slug/merge?with=<slug>`: both entries side by side (address, how and when created, claimed or not, actions, proposals, groups, links in force, managers), the entry the page proposes keeps (claimed, else older) and what blocks the merge.
- R2 `POST /entity-review/entities/:slug/merge` `{into}`: `:slug` goes into `into`, in one transaction that locks both entities in id order.
- R3 The address that goes, and its earlier slugs, redirect permanently to the one that stays; the entry that goes leaves the directory, its search, the sitemap and the reviewer's look-up.
- R4 Ties move (actions, proposals, groups, DReps, untied actions); a tie both have is kept once, on the one that stays.
- R5 Managers of both stay managers; claims, claim codes, tie requests, wallet links and attempts, changes waiting, logos, disputes, entity-supplied figures and donor names move; both counts are recomputed.
- R6 A claim waiting on the entry that goes keeps its sent time, so its place in the queue.
- R7 One account with an approved claim on both keeps one: the earlier approval.
- R8 The Records are joined, not rewritten: `entity_merges` records the merge and the Record of the one that stays reads every merged entry's entries by date; `merged` is added to the one that stays.
- R9 Each manager of either entry is told `merged`; an audit row names the reviewer.
- R10 An entry into itself (422), into one already merged or one already merged (409) is refused; there is no unmerge route.
- R11 A failure halfway leaves both entries as they were.
- R12 Both routes answer 404 off the allow-list.

## How the redirect works

`entity_slugs` is append-only and each entity's own slug must point at itself
(`entity_canonical_slug`), so the slug that goes cannot be re-pointed. Migration
`1796425500000-EntityMerges` adds `entity_merges` (append-only, one row per entry
that went, with its Record entry) and three SQL functions:

- `entity_current(id)` follows merges to the entry an id answers as now;
- `entity_by_slug(slug)` is that entry for any current, earlier or merged slug;
- `entity_joined(id)` is an entry and every entry merged into it, at any depth.

Every slug look-up (profile, claims, managers, details, disputes, wallet links,
tie requests, the reviewer look-up) resolves through `entity_by_slug`, so the
existing `{slug, redirected: true}` answer covers the old address. The merge
routes alone read slugs as stored, so they refuse an entry that was merged
instead of acting on the one that replaced it. A merged entry can no longer gain
a Record entry, a manager or a link (`entity_records_not_merged`,
`entity_merged_unclaimed`), nor a row in any table a merge moves (the
`<table>_not_merged` triggers of `1796425600000-EntityMergeMoves`): a write that
read the entry before the merge fails instead of writing against it. The guard
takes a key-share lock on the entity first, so a write that arrives while a merge
holds the entry waits for it and then sees it.

Migration `1796425600000-EntityMergeMoves` lets the two append-only tables a
merge moves change their entity only along a recorded merge: entity-supplied
figures (`entity_follow_merge`) and donor names (the donor-name guard gains the
same branch). Every other edit is still refused.

## Decisions taken unattended

The question window closed without answers; these are the defaults asked.

1. The redirect goes through `entity_merges`, not by rewriting `entity_slugs` (above).
2. One account with an approved claim on both entries keeps the earlier approval; the other claim moves and ends, `ended_by` Lido Nation, reason "Merged: this account already manages `<entry that stays>`". No removal message is queued; the account is told `merged`.
3. Pairs the ticket does not settle are refused with 409 and nothing changes, listing what to settle first (`blockers`, also returned by the comparison): one account with a waiting claim on one entry and a waiting or approved claim on the other; a wallet link in force on both for one action; an action tied on one entry and untied on the other; an open tie request on both for one action.
4. Of two changes waiting on one field, the older is `superseded`, as a newer change does today.
5. A duplicate tie, untie, group or DRep keeps the row of the entry that stays; a duplicate claim code keeps the one on the entry that stays.
6. The body is `{into}` only; the audit reason is "The same organisation was listed twice" (spec 18 section 8 gives the merge no reviewer's words).
7. The Record entry and the audit row go on the entry that stays; its Record shows the merged entries' entries by date.

## Verification

```sh
cd backend
ENTITIES_TEST_DATABASE_URL=postgres://… pnpm test:e2e test/entity-merge.e2e-spec.ts
```

`test/entity-merge.e2e-spec.ts` builds its own schema with every entity
migration and runs the HTTP routes against PostgreSQL: both directions of a
merge, the redirect, moves, counts, the joined Record, messages and audit, the
waiting claim's place, the duplicate manager, superseded changes, donor names and
figures, every refusal with an unchanged snapshot, a forced failure halfway, and
both migrations down and up.
