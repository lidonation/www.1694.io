# The vendor and the work of each tracked project (#940)

Every tracked treasury project names the organisation that received the money and links to the public work it produced. Both keep their source and their reviewer. Where nothing was found, that is written down with where we looked.

This is the data that [spec 939](939-compare-projects.md) needs: only a reviewed vendor says which organisation is behind a project.

## Requirements

- **R1** A vendor has its own review, apart from the match between a withdrawal and a project. It is reviewed, suggested, looked for and not found, or not looked for yet.
- **R2** Only a reviewed vendor is public. A suggested one never is, even on a reviewed match.
- **R3** A reviewer can accept a suggested vendor, name another entity of the registry, or record that none was found. Each needs evidence, and the history keeps what it replaced.
- **R4** A project has one vendor. A decision covers every withdrawal matched to that project.
- **R5** Each of the 68 tracked projects has a reviewed vendor, or a written reason why not.
- **R6** A vendor that the registry did not have is added with its public record.
- **R7** Each confirmed work link to a treasury award has a public source and a reviewer. There is no second kind of link.
- **R8** Every tracked project without a work link has a written reason, or the place we looked.
- **R9** The Mainnet test projects are never linked.

## The columns

Three columns join `treasury_action_matches` ([spec 866](866-treasury-action-matches.md)).

| `vendor_entity_id` | `vendor_evidence` | `vendor_reviewer`, `vendor_reviewed_on` | Meaning                  |
| ------------------ | ----------------- | --------------------------------------- | ------------------------ |
| Set                | Set               | Set                                     | Reviewed. Public         |
| Set                | Set or null       | Null                                    | Suggested. Private       |
| Null               | Set               | Set                                     | We looked and found none |
| Null               | Null              | Null                                    | Nobody has looked        |

The database refuses a review without evidence, half a review, and evidence that belongs to neither a vendor nor a review. The migration gives the vendors already on reviewed matches the evidence, reviewer and date of their match. Reverting it drops the vendors that are only suggested, because the older code would publish them.

## Reviewing a vendor

`POST /entity-review/treasury-matches/:id/vendor` takes the contract, the project, the slug of the vendor or `null`, the evidence and the `revision`. It answers like the match decision does ([spec 878](878-treasury-match-review.md)).

- It works on a reviewed match with a contract. An ordinary wallet has no project to name a vendor for.
- For a project, it writes to every withdrawal matched to that project, and each gets a history row. For a contract without a project, it writes to this withdrawal only.
- A new match for a project that other withdrawals have takes their vendor and its review. A suggestion stays a suggestion.
- All decisions on matches and vendors run one at a time, so two withdrawals of one project cannot end with different vendors.
- The queue lists withdrawals without a match first, then those whose vendor nobody has reviewed, then the rest. Only the first group counts as waiting.

## The research

`backend/src/treasury-matches/data/project-vendors-2027-01-02.json` holds the answer for each project, and [the implementation notes](../implementation/940-project-vendors.md) give the counts and the open points. Strong public proof is recorded as reviewed by "1694.io research". Weak proof is a suggestion. The migration never replaces a vendor that a reviewer decided.

## Test cases

1. The public reader gives a reviewed vendor, and null for a suggested one and for none found.
2. The database refuses half a review, a review without evidence, and evidence on its own.
3. Accepting, changing and recording "none found" each keep evidence, reviewer and history.
4. A decision on a project that two withdrawals share changes both, with a history row each.
5. An out-of-date `revision` answers 409, and an unknown entity or project 422. Nothing is saved.
6. Changing the match keeps the review of the vendor, and a suggested vendor stays suggested.
7. All 68 projects have a reviewed vendor or a written reason, and no test project is listed.
8. A vendor decided by a reviewer survives the import.
9. By hand, when the file is made: vendors with several projects share the payout address or the contract that their evidence names.
10. Every work link of a treasury award has a public source, and every confirmed one a reviewer.
11. Every tracked project has linked work or a written reason, never both.
