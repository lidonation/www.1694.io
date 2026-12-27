# Which enacted actions are still in force (#840)

`GET /governance-actions/:id` returns `force` for an enacted action. The action page
shows it under the status steps, and the structured data repeats it
([#437](437-webpage-json-ld.md)).

| Field | Meaning |
| --- | --- |
| `state` | `in_force`, `partially_in_force` or `not_in_force` |
| `replacedBy` | later actions that took over all or part of this one, oldest first |
| `replaces` | earlier actions this one took over, with `effect` |

`effect` is `repeals` when nothing of the earlier action was left after this one, and
`amends` when a part of it stayed. The links name the actions that made the change,
which may not be the next one enacted: on Mainnet the parameter change of epoch 638
replaced the one of epoch 526, not the one of epoch 614.

## Rules

The ledger only enacts an action that builds on the last enacted one of its kind, so
the order of enactment gives the chain. There are four chains: constitutions, hard
forks, parameter changes, and committee updates together with motions of no
confidence. The project owner decided the rules for withdrawals, parameters and
motions on 24 December 2026.

- F1: a later constitution or hard fork replaces the earlier one completely.
- F2: a parameter change stays in force for each parameter that no later change set.
  Cost models count one by one, by Plutus version. The parameters come from the
  gateway route `/governance/proposals/{tx_hash}/{cert_index}/parameters`.
- F3: a committee update puts its members and the quorum in force. Every later update
  sets the quorum again, so the earlier one is at most partly in force: while a member
  it added still serves. A member that a later update removed or gave a new term no
  longer counts, nor one who resigned or whose term is over. The gateway's committee
  answers the last two. The newest update is in force whatever its members' terms.
- F4: a motion of no confidence ends every committee update before it, and the next
  update ends the motion.
- F5: a treasury withdrawal is completed once paid, and an Info action is only
  recorded. Neither has `force`.
- F6: for a constitution `state` comes from `ConstitutionService`, which asks the
  ledger, so the action page and the Constitution page cannot disagree.

## When we cannot say

`force` is null, and the page and the markup say nothing, when:

- two actions of one chain were enacted in the same epoch, for those two;
- the parameters or the body of the action, or of a later one, cannot be read;
- the ledger does not confirm the constitution in force, for the newest one;
- the committee cannot be read and only its members can settle the answer;
- the answer takes longer than five seconds.

An earlier action whose effect cannot be read is left out of `replaces`. A linked
action whose title takes longer than two seconds has a null `title`, and the page
shows its ID instead. An answer without parameters is not kept, so the next read asks
again. An outage never fails the action page. What an action changed never changes
itself, so it is kept in the shared chain cache.

## Code and tests

`backend/src/governance-actions/action-force.ts` holds the rules and
`action-force.service.ts` the reads, tested in `action-force.service.spec.ts`. The page
part is `GovernanceActionSteps.tsx`.
