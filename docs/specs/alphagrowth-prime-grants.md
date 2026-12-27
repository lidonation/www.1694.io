# AlphaGrowth: Cardano PRIME grants

Shows the ecosystem grants AlphaGrowth gives out through Cardano PRIME as a grant round of the `alphagrowth` group, and ties each grant to the entity behind it. It reuses the grant rounds from [789](789-intersect-committee-grants.md) and the catalogue import from [entity catalogue v2](entity-catalogue-v2.md).

## Sources, read 2026-12-27

- [Cardano PRIME Quarterly Report 1](https://blue-careful-catshark-349.mypinata.cloud/ipfs/bafybeifsjl67pok5pyyu5pk6toaim7o4axdm7e6nvon4biumn3xiv3ieje) by AlphaGrowth: the 25 approved grants, their status on December 7, 2026, the launch schedule and the programme totals.
- [DRep Council, Alpha Growth OG](https://drepcouncil.org/?view=g%3Aalpha-growth-ogs%3Aproposals): the Operating Group's vote on each item in waves 1 to 4, with the legal name of each grantee. The fifth wave (Monte) is not listed there, so its row cites the report.

## Requirements

1. One cycle, `cardano-prime-grants`, holds 26 rows: the 25 approved grants, and Liqwid V3 as `closed`. The Operating Group approved Liqwid V3 in wave 1, but it isn't in the later list of approved grants. The report says two first-wave items did not go forward and does not name them.
2. The first-wave item "PRIME Grantee Audit Partners" has no row. It covers the same TxPipe and Midgard Labs audits as their own two items.
3. Amounts for single grants are `not published`. The programme totals ($5,255,000 committed, $1,446,167 paid) are reported figures of the cycle and are never divided between grants. The number of grants and the amount paid use the metric names the lump-sum summary reads (`awards_count`, `distributed_ada`), as text, so its cards quote AlphaGrowth in dollars and never convert.
4. A milestone is `delivered` or `in-review` only where the report says so. Planned launches are `pending`, with the planned month in the label.
5. Every grant has one entity tie with the source `alphagrowth`. 16 entities are new; the other 8 are already in the catalogue. New entities have no logo until one is approved.
6. The group copy says seven members and a 51% threshold, in every language. The report is listed as a source of the group, and the evidence for the decision rule is `reported` from it.

## Seed and migration

`backend/src/funding-groups/data/alphagrowth-prime-grants-2026-12-27.json` and `backend/src/entity-registry/data/prime-grantees-2026-12-27.json`, loaded by migration `AlphaGrowthPrimeGrants`. Both files are pinned: an update needs new dated files and a new migration. Rolling back removes the cycle, its ties and the import record, and restores the group copy, evidence and sources. The new entities stay.

## Test cases

- The seed holds 26 rows, 25 of them not closed, across 23 grantees; 15 grantees are in progress, as the report counts.
- No row carries an amount, and every amount states why.
- Every grant has exactly one tie, and known entities keep their id and kind.
- On PostgreSQL the migration publishes the round as the default cycle, runs twice without change, rolls back and applies again.
- The migrated copy equals the English messages, so translations still apply, and the migrated group record equals `catalogue-v3.json`.
- The cycle summary quotes the number of grants and the dollars paid.
