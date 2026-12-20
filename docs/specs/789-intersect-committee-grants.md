# Intersect committee grants as grant rounds

Spec for [#789](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/789). Source data: the [Intersect Committee Grants register](https://docs.google.com/spreadsheets/d/16JnjVFaGl5es6ippb5A-ENxk1c9A4LM-ylmAghsUT7k/edit), built 2026-12-20 from the public Intersect GitBooks and the IntersectMBO `product-website` milestone pull requests.

## Goal and boundaries

Show the grants Intersect and its committees have awarded as **grant rounds** in the off-chain proposals list, give each grant its own detail page with milestone evidence, and show a committee's or a past grantee's grant history on their 2026 budget proposals.

The data is app-owned off-chain data, allowed by [Remove chain sync](remove-chain-sync.md). It loads from a dated, pinned seed through a reviewed migration. There are no chain reads, no upstream writes and no request-time scraping. A live sync of milestone pull requests is out of scope.

## Requirements

### R1. A grant round is a cycle of the `intersect` group

A grant round is a funding cycle with `round: "grant"`. Cycles without `round` are budget votes, so existing catalogues and frozen seeds stay valid. Grant rounds have no upstream source, no on-chain actions, no mandate action and no poll threshold.

The seed defines these rounds:

| Slug | Label | Committee |
|---|---|---|
| `intersect-grants-2024` | 2024 Intersect community grants | Intersect / CDH |
| `civics-cip149-2025` | 2025 Civics CIP-149 grant | Civics Committee |
| `osc-posm-2025` | 2025 Open Source Committee POSM | Open Source Committee |
| `product-research-2026` | 2026 Product Committee research grants | Cardano Product Committee |

Each round has four steps: `call` (call or RFP published), `awarded`, `delivering` and `complete`. A grant reaches the steps its published status supports.

A grant round never becomes a group's default cycle while that group has a budget-vote cycle with records. This applies to both the funding-groups menu and the group detail page.

### R2. A grant is a `grant` row

`proposalListRowSchema.kind` gains `grant`. A `grant` row must carry a `grant` block, and any other kind must not carry one. A grant row has no `action`, `distributionTransaction`, `recipientAddress` or `poll`. A non-grant row's validation is unchanged.

The `grant` block holds:

- `committee`, `programme` and an optional `cohort`
- `grantee`, an optional `country`, the `deliverable` and an optional `scope`
- `status`: the text as published, plus `state`, which is one of `complete`, `in-progress`, `closed`, `awarded` or `unknown`
- `milestones`: an ordered list, each with an `id`, `label`, `state` (`delivered`, `in-review`, `pending` or `unknown`), up to 10 `evidence` URLs and an optional `date`. Milestone IDs are unique within a grant.
- optional `closeOutReport`, `call` (`title` and `url`), `page` (the grantee page), `proposal` (the submitted proposal or repo) and `fundedFrom` (text naming the budget)
- `source`: the page the facts came from, with its read date

The row's `awarded` figure is the published ADA amount (`availability: reported`, `mark: reported`), or `not published` with a reason. It is never 0 for a missing amount. `requested` and `paid` are `not published` unless a source states them. `vendor` holds the grantee.

The catalogue refuses non-proposal rows that mention TxPipe, a guard against shipping design samples. The Open Source Committee bug bounty row is therefore titled for its operator, GitHoney, and its note states why.

### R3. List

`GET /actions-proposals?group=intersect&cycle=<round>` returns grant rows like any stored row, with filters `committee`, `programme` and `state`. The funding-groups payload reports each cycle's `round` so the picker can group cycles.

On screen, the cycle picker shows two groups, **Budget votes** and **Grant rounds**. A grant card shows a "Committee grant" tag, the grantee, programme and cohort, the awarded figure (or "Not published"), the status, and milestones delivered out of total.

The CSV download includes grant rows, with their kind, so they can be told apart.

### R4. Grant detail page

`GET /actions-proposals/records/:id` for a grant returns the usual record frame plus its `grant` block. It returns no upstream text, poll, ballot or voter data. The page at `/cardano-governance-proposals/[id]` shows:

- a header with the grantee, deliverable, committee, programme, cohort, awarded figure and status
- the scope
- the milestones, each with its state, date and evidence links
- the close-out report, call or RFP, grantee page, proposal or repo, and funded-from text, when present
- the source and its read date

The vote, poll and DRep-voter blocks do not render. Outbound links are validated `http(s)` URLs.

### R5. Track record on 2026 proposals

A reviewed link table in the seed ties a 2026 proposal to grant history.

- **Committee links** tie a committee's proposal to the grant rounds that committee ran: Product Committee to `product-research-2026`, Civics to `civics-cip149-2025`, and Intersect to `intersect-grants-2024`.
- **Grantee links** tie a proposer's proposals to the grants they received: MLabs and Voltaire Swarm.

A title or name match can suggest a link but never establishes one. Every link records its basis, evidence and review date.

The record response for a linked proposal includes `trackRecord`: its kind (`committee` or `grantee`), a label, the number of grants, ADA awarded where published (counting only published amounts and saying how many are missing), milestones delivered out of total, and the grants with their cycle, title, awarded figure and status. A proposal with no link has no `trackRecord`.

List rows for linked proposals carry a compact `trackRecord` (grants and ADA) for a badge. On screen, the proposal detail shows a **Previous round** card for committee links and a **Track record** card for grantee links, each linking to the grants.

### R6. Seed and migration

`backend/src/funding-groups/data/intersect-grant-rounds-2026-12-20.json` holds the rounds, their proposal lists and the link table. Migration `IntersectGrantRounds` takes the catalogue advisory lock, validates the rounds with the catalogue schema and upserts them through `writeFundingCatalogue`. Rolling back deletes those cycles. The seed is pinned: later updates need a new dated file and migration.

## Test cases

1. A `grant` row with a grant block and milestones validates.
2. A `grant` row without a grant block, or with an `action`, distribution transaction or recipient address, is rejected.
3. A non-grant row carrying a grant block is rejected.
4. Duplicate milestone IDs in a grant are rejected.
5. Every seed round parses with the catalogue cycle schema and has `round: "grant"`, no upstream, no actions and no mandate action.
6. Seed totals match the register: 2024 Intersect grants 3,701,361 ADA across 75 grants, and Product Committee 2026 382,400 ADA across 8 grants.
7. No seed row mentions TxPipe, and every evidence, call and page URL is `http(s)`.
8. Every seed link names an existing grant row or round, has a basis and evidence, and no proposal is linked twice.
9. The default cycle skips a grant round when a budget-vote cycle has records.
10. The record for a grant returns its grant block and no upstream text, poll or voter data.
11. The track record for a committee proposal summarises its rounds. An unlinked proposal has none. Amounts that aren't published are counted as missing, not as 0.
12. Frontend: the picker groups Budget votes and Grant rounds. A grant card shows the tag, "Not published" for a missing amount and milestones delivered out of total. The grant page hides the vote and voter blocks and lists milestone evidence. The track-record card renders for a linked proposal.
