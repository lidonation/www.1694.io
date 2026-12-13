# DRep queue and action review (#581)

The build of [spec 20](ui-ux/20-voting-center-drep.md), sections 5 and 6, without the sentiment panel (#580), rationale (#582), voting (#583) and batch voting (#584).

## API

Both reads need a DRep session from #561 (`__Host-governance1694`). A delegator session gets 403 `wrong_governance_role`, no session 401 `governance_sign_in_required`. Nothing is read before that check.

- `GET /voting-center/queue` returns `drep` (`id`, `name`, `delegators`, `stakeLovelace`), the chain `epoch` and `actions`: every live action (the #576 `activeActions` set), closing soonest first, then oldest submission. Each has `action` (`txHash#index`), `title`, `type`, `submittedAt`, `expiryEpoch`, `closesAt`, `signals`, `vote` and `status`.
- `GET /voting-center/actions/{txHash%23index}/review` returns one of those rows plus `survey` (`txHash`, `index`, `source`: `linked`, `pinned` or `platform`, `title`, `endEpoch`) and `treasury` (`withdrawalLovelace`, and `treasuryLovelace`/`treasuryEpoch` from the newest complete `treasury_epochs` row, or null). A non-live action is 404, which the page shows as closed.

The tally, thresholds and voting bodies on the review come from the public `GET /governance-actions/{gov_action id}` the action page already uses.

## Signals

`signals` counts the latest counted CIP-179 answer per stake credential, role Stakeholder, on the action's Stakeholder survey from #576, from credentials whose newest `drep_delegators` row names this DRep (any of its legacy and CIP-129 ids). The credential is turned into a CIP-19 reward address for the configured network to match that table. `lead` is the choice with the most answers (null with none or a tie at the top). `tooClose` is rule F2: shares are rounded to one decimal, half up, and a lead under 5.0 points (a tie is 0) is too close.

## Status

The API sends `open`, `voted` or `changed`. `changed` means the DRep's vote in force (newest by slot and transaction index) is not the current lead, the lead is not too close, and the lead is not the one there was when that vote was cast (the same tally over answers up to the vote's transaction). Re-voting therefore never sets it by itself. A vote without a chain position is never `changed`.

The browser adds Drafting: per spec 20 decision 11 a saved choice stays on the device (`localStorage` key `1694.votingCenter.choice.v1:<DRep credential>:<txHash#index>`, the choice only). No vote and no saved choice is Not started; opening an action changes nothing. #582 adds its rationale draft to the same rule.

## Pages

- `/[locale]/voting-center` shows the queue to a DRep session and the sign-in to anyone else (spec 21, decision 1). Filters: all live, to do (not started and drafting), voted (voted and changed), changed. Orders: closing soonest, newest, most signals.
- `/[locale]/voting-center/actions/{gov_action id}` is DRep-only. Anyone else sees the not-a-DRep page; its last line sends a delegator to the Voting Center. "Your vote" is sticky from 1024 px; below that, "Go to your vote" moves focus to its heading.
- "Vote on several", "Review and vote" and "Change your vote" are shown disabled, with a line saying they are not available yet, until #584 and #583 build them.

## Chain data

The queue and review read `proposals`, `proposal_votes`, `drep_delegators` and `treasury_epochs` the way #576 does. Since the chain writers were removed these tables no longer update, and [remove-chain-sync](remove-chain-sync.md) R5 moves both readers to the gateway before R6 drops the tables. Surveys and delegator answers already come from the gateway's `surveys` routes ([gateway-action-surveys](gateway-action-surveys.md)); the `cip179_*` tables are dropped.

## Tests

`VOTING_FEE_TEST_DATABASE_URL=… pnpm test src/voting-center` in `backend` (PostgreSQL fixture: delegators split across DReps, a redelegation, a script credential, uncounted and DRep-role answers, Changed and a re-vote). In `frontend`: `pnpm test src/lib/votingCenter.test.ts src/tests/components/VotingCenter.test.tsx`, and the Cypress specs `WalletConnection/votingCenterQueue.cy.ts` and `WalletConnection/governanceRoleSignIn.cy.ts` against a production build.
