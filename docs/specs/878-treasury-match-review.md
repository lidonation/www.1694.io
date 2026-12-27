# Reviewing treasury matches (#878)

A reviewer confirms which projects a treasury withdrawal paid from `/review/treasury`, without a code change. The table and what readers get are in [spec 866](866-treasury-action-matches.md).

## The queue

- It lists every enacted Mainnet withdrawal: those with no reviewed match first, then the matched ones so they can be corrected. Each part is oldest first, by enactment epoch.
- Only withdrawals with no reviewed match count as waiting. The count comes from the gateway. When the gateway does not answer within 3 seconds the count is `null`, and the other review queues work as usual.
- Off Mainnet the queue is empty, because no contract is tracked there ([spec 864](864-treasury-tracking.md#preview)).
- Access is the same as on every review queue: anyone not on the reviewers' list gets a 404.

## A decision

| Decision | What it writes |
| --- | --- |
| One or more projects | One `project` row for each project, with the contract that holds it |
| Contract level only | One `contract` row for each contract |
| An ordinary wallet | One `wallet` row |
| Remove the match | No row. The withdrawal is unmatched again |

- Evidence is required for each, at most 5,000 characters. It is never public.
- The reviewer's stake address and the UTC date are saved on every row.
- A decision replaces all reviewed rows of that withdrawal in one transaction, so two kinds never mix. A suggestion for the same project becomes the reviewed row. Other suggestions stay.
- The vendor is not chosen on this screen. A project or contract that stays keeps the vendor it had. A new one has none.
- A project from an earlier match brings its contract. Changing the project changes or clears that contract, unless the reviewer entered another one.
- Suggestions are never created here. "Use" only copies one into the form.

Two reviewers cannot overwrite each other. Reading a withdrawal gives a `revision` of its reviewed rows, and a decision sends back the one its form was opened with. A renamed vendor does not change it. Under the table's own lock, a decision whose `revision` is out of date is refused with a 409.

The database still refuses test projects and duplicates. The API answers 422 with a sentence for the reviewer, and nothing is saved.

## History

`treasury_action_match_changes` gets one row for each decision: the rows before and after with the vendor's ID, the evidence, the reviewer and the time. It is append-only, and operators can read it in the CMS. The matches loaded by the migration have no history row, but the first change to one records what it replaced.

## API

All under the reviewer guard, with `Cache-Control: no-store`. `:id` is the governance action ID.

| Route | Answer |
| --- | --- |
| `GET /entity-review/treasury-matches?page=&pageSize=` | One page of the queue |
| `GET /entity-review/treasury-matches/:id` | The withdrawal, its matches, suggestions, history, `revision`, and the contracts and projects of earlier matches |
| `POST /entity-review/treasury-matches/:id/decision` | Its matches, suggestions, history and new `revision`, read in the same transaction |

## Limits

- The project and contract fields offer what earlier matches used and take anything else. There is no list of vendor projects to check against until #868 stores them, so a mistyped ID is accepted.
