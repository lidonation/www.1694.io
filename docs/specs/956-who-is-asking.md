# Who is asking, on the voting screen (#956)

A voter opens "Who is asking" on the voting card and sees the entity behind an action and what it did with earlier treasury money, without leaving the vote. DReps, stake pool operators and committee members share the card, so they all get the row.

The design is board C of the [mockup canvas](https://claude.ai/artifact/R7RsEqJXUXdiezZYRR1mE5#artboard-InCard), which is private to its owner.

## Requirements

- **R1** "Who is asking" is a second row under "What it asks for". Both rows are the same component, and each opens and closes on its own.
- **R2** The closed row gives the key fact: the entity and its awarded total, or "No linked entity".
- **R3** The row starts open when an entity is linked and the vote bar is pinned. It starts closed where the bar is not pinned (a card under 36rem, as on a phone) and when no entity is linked. Once the reader opens or closes it, that choice stays while they move between actions.
- **R4** With a linked entity, one side shows its logo or initials, name, kind, claimed status, description, website, number of repositories, how it was linked to this action, and a link to its full record. The other side shows its treasury record. The sides stack on a narrow card.
- **R5** Only awards from the Cardano treasury count, and never the action being voted on. An award shared with another entity is in no total, and the card says how many were left out.
- **R6** Currencies are never added or converted. Each has its own line.
- **R7** The percentage paid uses only awards whose payments are published, in the currency they were awarded in. What is left out is named. The word is "paid", never "delivered".
- **R8** "Show all awards" opens the list of every earlier treasury award, by funding round.
- **R9** When a repository or app is linked to this action and to an earlier treasury award, the card says that it was funded before, with the amount, the round, and whether the link is suggested or confirmed. Work linked to one of them only says nothing. Two apps that share a name are told apart.
- **R10** Without a linked entity the card says so, and shows what the chain gives: where the deposit returns, where the funds go, and the deposit. Another action on the list that returns its deposit to the same address is named. It is never called the same proposer.
- **R11** A failed read says so and offers a retry. It never shows 0 or an empty record, and never blocks voting. A funding source that could not be read is named. While a check is still running, the card says so. When the body of work comes without the treasury, the card says that it could not check for earlier funding.
- **R12** An entity that is also a funding group links to its group page in place of totals.
- **R13** The entity is read for the selected action only. The profile and the body of work are read once the row is open.
- **R14** All six languages, by keyboard, and with the state of the row given to screen readers. The pinned vote bar never covers the control that has the keyboard focus.

## Choices

- **Before** means every other enacted withdrawal of the entity. The API lists an action once it is enacted, so an open action is not in the list. It is left out by its ID anyway, for an action that was enacted while the page was open.
- **Years.** The percentage is worded "24% of 2026 awards" when each year has either all of its payments published or none. Otherwise it counts awards: "24% of 3 awards".
- **An award paid in another currency** than it was awarded in is in no percentage, because that would need a conversion. What was paid still has its own line.
- **Funded before** is "Confirmed" only when both links are, to this action and to the earlier award. A link to a whole organisation names no single work, so it does not count. Awards of other sources are not in this box, because the record is about the treasury.
- **The same return address** is looked for among the live actions on the voter's list, once the row is open. When one of them cannot be read, or has no published address, the card says that it could not check.

## API

No new route. `GET /entities/:slug/body-of-work` leaves out links to a request that nobody funded, which is every open action, so R9 had nothing to match. Each repository and app now also has `requests`: the treasury actions it is linked to that are not among the awards.

```json
{ "link": "suggested", "organisation": null, "action": "<tx hash>#0" }
```

A request can be open, expired or dropped. The list is empty while the treasury cannot be read, because a funded action would look unfunded. The field is optional on the page, so it works with an older API.

Linking the open actions to entities or work is not part of this ticket. Nothing shows in this box until a reviewer adds those links.

## Test cases

| Requirement | Test |
| --- | --- |
| R1–R4, R8–R14 | `frontend/src/tests/components/ProposalContext.test.tsx` |
| R3 between actions, R11 voting | `frontend/src/tests/components/VotingCenter.test.tsx` |
| R5–R7, R9 | `frontend/src/tests/lib/treasuryRecord.test.ts` |
| R9 links | `frontend/src/tests/lib/entityBodyOfWork.test.ts`, `backend/src/entity-registry/entity-body-of-work.sql.spec.ts` |
| R3, R14 | The voting screen in `frontend/cypress/e2e/Accessibility/site.cy.ts`, both themes and phone width |

[Compare 2.1](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/945) and [2.2](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/946) put a delivery record on the public pages. When they land, this row uses the same record.
