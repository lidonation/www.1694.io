# Cardano Builder DAO: member funding rounds

Lists every funding request members made in both rounds of the `cardano-builder-dao` group, paid or not, with its amount, member vote, payment and the entity behind it. It reuses the cycle lists and the catalogue import from [entity catalogue v2](entity-catalogue-v2.md).

## Sources, read 2026-12-28

- Member votes on Clarity: [round 1](https://www.clarity.vote/organizations/cardano/CardanoBuilderDAO/governance) and [round 2](https://www.clarity.vote/organizations/cardano/CBDAORound2/governance).
- Payout votes on Clarity, which name each receiver and amount: [round 1](https://www.clarity.vote/organizations/cardano/CardanoBuilderDAO/governance/proposals/0) and [round 2](https://www.clarity.vote/organizations/cardano/CBDAORound2/governance/proposals/1).
- Payout transactions: [round 1](https://cexplorer.io/tx/d26820ad0c61c1d2431a77c99ba462c89b5216b6a39af9147a32f6a989c6d19c), 29 September 2025, and [round 2](https://cexplorer.io/tx/9bc4d9ea838d63d9248b0034fa4a2c558068c01edc114c47c8b80e252cff2730), 18 March 2026.
- [Round 1 funded applications](https://docs.google.com/document/d/1Ge7R6ILmvwkqPrCP0HTHVTmtuMR7jAbzgMYJYPflwHc), [round 2 results sheet](https://docs.google.com/spreadsheets/d/1yFQIl_Es4jlAyG6B3A_TsAPpxz5sljG9Nh2QB4bpiEo) and the [KPI dashboard](https://cbdao.taptools.io/).

## Requirements

1. Round 1 lists 27 requests: 20 paid, 6 not passed, 1 not paid. Round 2 lists 29: 14 paid, 11 not passed, 4 passed with no money left.
2. A paid request is an `award` with its recipient address and payout transaction. An unpaid request is a `proposal` with zero awarded and paid, and no recipient. The import rejects any other combination.
3. The chain decides what was paid. The KPI dashboard counts 18 funded projects in round 2; the payout transaction pays 14, so 14 is shown.
4. Each request carries a `memberRequest`: a neutral summary, the dollars asked for, the member vote, the outcome, links, and the targets the project set. Targets and results are the project's own figures and are labelled as not checked by 1694.io.
5. Outcomes follow the DAO's Code of Conduct: more yes than no votes to pass, largest lead paid first, and only in full. NEWM passed in round 1 but is not in the payout. No published reason was found, and its page says so.
6. The payout price of each round ($0.66336 and $0.21152 per ada) is shown as the DAO's price, which is 20% below the market price.
7. The ₳355,810 returned to the treasury is one sum for the whole DAO. It is shown once, under round 2, and is not split.
8. A round's summary does not show an amount "remaining" from the lump sum, because both rounds spend the same one.
9. An unpaid request's page shows the request, its vote and its outcome. It does not show the empty sections of a budget proposal.
10. Every request is tied to an entity: 40 entities, 20 of them new. Each new entity has its official logo, taken unaltered from its own website, X profile or GitHub organisation (approved 2026-12-28). Big BLYMP's website cannot be reached, so its entry comes from its [X profile](https://x.com/bigblymp) and its [closing announcement](https://x.com/bigblymp/status/1989072184283955427).

## Seed and migration

The seeds are `backend/src/funding-groups/data/builder-dao-rounds-2026-12-28.json` and `backend/src/entity-registry/data/builder-dao-members-2026-12-28.json`. The migration `BuilderDaoRounds1798435200000` writes both. It keeps the details of entities that already exist. Later changes need new dated files and a new migration.

## Test cases

- The seed holds 27 and 29 requests, and the payouts add up to the chain's ₳5,541,336 and ₳5,682,679.
- Each paid amount equals the dollars asked for at the round's price, and goes to one address per award.
- Unpaid requests have zero awarded and paid, and no recipient.
- In round 2, no passed but unpaid request had a larger lead than a paid one.
- On PostgreSQL the migration runs twice without change, rolls back and applies again.
- A record returns its `memberRequest`; a paid outcome on anything but an award is rejected.
- A card shows the outcome, dollars and vote; an unpaid page shows the request without empty proposal sections.
