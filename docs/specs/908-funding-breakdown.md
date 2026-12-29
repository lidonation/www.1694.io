# What makes up an entity's awarded totals (#908)

A visitor could not check the awarded totals on an entity page, because nothing said which governance actions and proposals they add up. Each awarded total now opens a list of the awards behind it.

## Requirements

| ID | Requirement |
| --- | --- |
| R1 | `GET /entities/:slug` returns every award behind `awardedTotals`, and the counted ones add up to it exactly |
| R2 | An award that is not counted is listed with its reason and no amount |
| R3 | "Awarded by all programs" and "Awarded" each open their own list, with a link to each action and proposal |
| R4 | No total changes, and the entity directory does not carry the lists |

Distributed and Returned have no breakdown. One project can pay for several actions, so their amounts do not split by action.

## API

`awardItems` is absent when there is nothing to list, and for an entity that is also a group. Counted awards come first, ada before other currencies and the largest first.

| Field | Meaning |
| --- | --- |
| `kind` | `action`, `proposal`, `entity` (the entity's own figure, which stands in for its ada awards) or `catalyst` (Project Catalyst, one total for each currency) |
| `id`, `title` | For an action or a proposal. `title` is null when it could not be read |
| `amount` | `ticker` and an exact decimal `amount`, for a counted award |
| `notCounted` | `unpublished`, `shared` (with another entity) or `catalyst` (Project Catalyst could not be read), in place of `amount` |
| `ticker` | The currency of an award that is not counted, where it is known |

An action that carries a proposal is listed once, as the action. An award of 0, such as an expired withdrawal, is listed with 0.

## Page

- The list is closed at first. Its button names the total for screen readers.
- "Awarded" lists the ada awards only, without Project Catalyst, as its total does. When that total is missing, "Awarded by all programs" has the list; if neither total can be shown, "Awarded" has it.
- A proposal that no funding round lists has no page, so it shows its ID without a link.

## Test cases

| Requirement | Tests |
| --- | --- |
| R1, R2 | `entity-totals.spec.ts` (including generated mixes), `entity-funds.sql.spec.ts`, `entity-profile.sql.spec.ts` |
| R3 | `EntityProfile.test.tsx` |
| R4 | `entity-totals.spec.ts`, and the unchanged totals in the existing specs |
