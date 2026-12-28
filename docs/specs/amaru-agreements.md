# Amaru: treasury withdrawals and contributor agreements

Lists both treasury withdrawals of the `amaru` group and every contributor agreement paid from them, with each payment, the agreed milestones and the company behind it. It reuses the cycle lists and the catalogue import from [entity catalogue v2](entity-catalogue-v2.md).

## Sources, read 2026-12-28

- [Amaru treasury repository](https://github.com/pragma-org/amaru-treasury): the 2025 payment journal, and the contract addresses of both years.
- The payment records the maintainer committee writes into its 2026 transactions (metadata label 1694), and the agreements they point to.
- Koios: both withdrawals, and every transaction of the five 2026 treasuries and of the 2025 journal.

## Requirements

1. 2025 lists the withdrawal and 9 agreements. 2026 lists the withdrawal and 13 agreements.
2. The withdrawal is a `proposal` with its governance action. An agreement is an `award` with an `agreement` block: summary, area of work, currency, total, date signed, milestones, payments and a note.
3. Every payment names its transaction, date, amount, treasury and what it paid for. The amounts were checked against the chain. Swaps between ada and USDM, and moves between Amaru treasuries, are not payments to contributors and are not listed.
4. An agreement paid in USDM has no ada figure. Its card and page show US dollars for what was agreed and USDM for what was paid, and never a converted amount.
5. The paid ada of an ada agreement is the sum of its payments. The import rejects any other value.
6. The page of a company adds up the payments on its own USDM agreements as **Paid in USDM**, beside its ada totals and in none of them (#884).
7. Cycle totals stay those of the withdrawal and the treasury contracts. Agreements are not added to them.
8. The start of each cycle is the day its budget first went on chain: 6 May 2025 (Info action) and 23 February 2026 (withdrawal). The end is the end of the budget, 31 December. This settles the two start dates left open in section 4.5 of the [budget proposals spec](ui-ux/09-budget-proposals.md).
9. Pages link to transactions, not to the agreement or invoice files. Those files hold home addresses and the IP addresses of the people who signed.
10. A company named in the payment records has an entity: 8 are new, and Amaru and Sundae Labs already existed. Jacob Finkelman, a person, and Probst Partners, whose identity could not be confirmed, are named without an entity. Antithesis, Cyber Castellum and Open The Lead show their official logos, taken from their own websites (approved 2026-12-28). The other five have no logo because no official one was found.
11. An agreement without a known total is never shown as paid. Its state is "Payments made".
12. The page of an agreement adds only the funding steps and the return to its own details. It has no recipient, vote or action of its own.
13. An agreement is not counted among the proposals that a mandate action funded: the withdrawal that pays it already is.

## Known gaps

- The 2025 agreement files could not be read, so 2025 agreements show payments without a total or milestones.
- The hourly work of 2025 names no company in the journal. It is given to Sundae Labs because its invoice number is in their series.
- No payment for project management in April 2026 was found.

## Seed and migration

The seeds are `backend/src/funding-groups/data/amaru-agreements-2026-12-28.json` and `backend/src/entity-registry/data/amaru-contributors-2026-12-28.json`. The migration `AmaruAgreements1798441200000` writes both. It keeps the details of entities that already exist. Later changes need new dated files and a new migration.

## Test cases

- The seed holds 10 and 14 rows, each cycle opens with its withdrawal, and the payments add up to the amounts read from the chain.
- Milestones add up to the total of their agreement.
- An agreement on anything but an award, or with a paid figure that is not the sum of its payments, is rejected.
- On PostgreSQL the migration runs twice without change, rolls back and applies again.
- A card shows the state, area, agreed and paid amounts; a page lists each payment and milestone.
