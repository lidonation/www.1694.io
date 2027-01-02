# Treasury action matches (#866)

Every enacted treasury withdrawal is matched to the projects it funds, or marked as having none. A person reviews each match before it is published. No Sundae project names its governance action, and matching by title alone got 44 of 52 known pairs right, so a title is only a hint.

## The table

`treasury_action_matches` has one row per action and project, contract or wallet.

| Column | Meaning |
| --- | --- |
| `network`, `action_ref` | The withdrawal, as `<transaction hash>#<index>` |
| `tracking` | `project`, `contract` (contract level only) or `wallet` (an ordinary wallet) |
| `instance_id` | The treasury contract instance. Null for a wallet |
| `project_id` | The vendor project ID. Only for `project` |
| `vendor_entity_id` | The vendor's entry in the entity registry |
| `vendor_evidence`, `vendor_reviewer`, `vendor_reviewed_on` | How we know the vendor, and who confirmed it. Apart from the match ([spec 940](940-project-vendors.md#the-columns)) |
| `evidence` | Why the reviewer accepted the match |
| `reviewer`, `reviewed_on` | Who confirmed it and when. Both null means it is only a suggestion |

- One action can have several projects, and one project can appear under several actions.
- For a `project` row the instance is the one that holds the project. Some 2026 awards were paid into the Intersect 2025 contract and moved to the 2026 one.
- The database refuses reviewed rows of two kinds for the same action, duplicates, and the Mainnet test projects `EX-000-01`, `EX-000-02` and `12345`.

## What readers get

`treasury.tracking` on `GET /governance-actions/:id` is null until the withdrawal is enacted, and always null off Mainnet, where the tracked contracts are ([spec 864](864-treasury-tracking.md#preview)). After that it has a `state` of `project`, `contract`, `wallet` or `unmatched`, and the reviewed `matches`. `unmatched` means that nobody has reviewed the withdrawal. It never means zero paid, and suggestions never appear. The action page states the same thing in words.

A match names its vendor only once the vendor itself is reviewed ([spec 940](940-project-vendors.md)). A vendor merged into another entry in the registry is shown under the entry that stays.

The evidence, reviewer and suggestions are not in the public API. Operators can read them in the CMS.

## The first import

The migration loads `backend/src/treasury-matches/data/action-matches-2026-12-27.json`, which covers the 70 withdrawals enacted by 27 December 2026.

| Tracking | Withdrawals | Rows |
| --- | --- | --- |
| Projects | 60 | 72 rows, 67 projects |
| Contract level only | 8 | 16 |
| Ordinary wallet | 2 | 2 |

The 52 projects matched on 19 November 2026 keep the same actions, with "1694.io research" as the reviewer. Darlington reviewed the rest on 27 December 2026.

Their paid and scheduled figures come from the chain ([spec 864](864-treasury-tracking.md#what-the-api-serves)). A test keeps the project IDs of the November snapshot equal to the table's.

## Adding a match later

A reviewer confirms it at `/review/treasury` ([spec 878](878-treasury-match-review.md)). Do not edit the dated file.
