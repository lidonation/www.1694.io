# Your DRep voted: delegator vote notices

Milestone: Notification delivery (every event, every channel). Extends
[Voting Center notice delivery](587-voting-center-notices.md),
[the Adder notification POC](adder-notification-poc.md) and
[governance action notices](governance-action-notices.md).

The grid row "The DRep you delegate to votes" (`delegated-drep-vote`, delegators only) can
already be switched on for the inbox, Telegram and Discord, and `renderNotices` already
renders `DRepVoteSeen` ("Ada voted" / "Ada voted against your answer", with a rationale or
record link). Nothing produces the event. Adder already delivers every DRep vote to the
webhook, so this slice adds the producer.

## Requirements

- R1: For every DRep vote Adder delivers, each known delegator (`notification_recipient`,
  role `delegator`) whose **live** delegation, read when the vote is processed, is that
  DRep receives one `DRepVoteSeen` notice for that vote, on every channel they keep on.
  A delegator delegated elsewhere, undelegated, or always-abstain/no-confidence is not told.
- R2: When the delegator has a counted Stakeholder answer to the action's survey, the
  notice says whether the DRep voted with it or against it, and links to the vote
  rationale when they voted against it (existing copy and `sourceResponseId`). Without an
  answer it says only how the DRep voted.
- R3: The notice names the DRep (on-chain name, else the DRep ID) and the action (title,
  else its type), not raw IDs.
- R4: One notice per delegator per vote transaction and action (`drep-vote:<tx>:<action>`).
  A DRep changing its vote sends a new notice for the new transaction.
- R5: A rolled-back vote removes the unread notices and unsent chat jobs for it
  (`VoteRolledBack`). Messages already sent to a chat cannot be recalled.
- R6: Votes are processed within minutes. A vote first seen more than 30 minutes after its
  block time is recorded but not notified, so the live delegation stays a close stand-in
  for the delegation at the vote (no backfill, no replay notices).
- R7: Nothing reads the network inside the Adder webhook transaction; a failed gateway read
  never loses or duplicates a notice, and is retried until R6's window ends.

## Decision: live delegation

The notice uses the delegator's delegation as read from the gateway when the vote is
processed, normally seconds after the vote. This is a recorded exception to
[587](587-voting-center-notices.md) ("do not fetch a recipient's current delegation to
infer their delegation at a past vote"): the delegation is read at, not long after, the
vote, and R6 bounds the gap. Someone who re-delegated in the same few minutes as the vote
can be told about the wrong DRep's vote; that is accepted. The attested per-DRep
delegation history (2lovelaces/infrastructure#128) can replace it later without changing
the notice.

## Design

1. `notification_adder_vote` gains `delegators_done_at timestamptz` and `block_at timestamptz`
   (the Adder event timestamp, for R6). Ingest only adds `block_at` to the row it writes.
   Rows stored before the migration are marked done (no backfill).
2. The queue job `delegated-vote-notices` ([notice jobs](notice-jobs-queue.md)) runs every 15
   seconds, one run at a time and behind the `adder-notifications` pause switch. It takes up to 20 unprocessed votes, oldest first:
   - votes older than 30 minutes (block time) are marked done without notices (R6);
   - known delegators come from `notification_recipient`; their live DRep is read with
     the existing `stakeDelegation` reader, bounded concurrency, cached per run;
   - for delegators of the voting DRep, the counted answer is read from the action's
     Stakeholder survey (`stakeholderAnswers`), the DRep name from `gatewayDrepNames`,
     the action title and type from `readActionSummaries`, and the rationale anchor from
     the gateway's vote record;
   - `VotingCenterNotices.accept(DRepVoteSeen)` and `delegators_done_at` are written in
     one transaction under the shared notification lock, so a retry never duplicates.
3. A gateway failure leaves the vote unprocessed for the next run (R7) and fails the job.
4. Adder rollback already deletes `notification_adder_vote` rows; it also calls
   `VotingCenterNotices.rollback({kind: 'VoteRolledBack', ...})` for each removed vote (R5).
5. Throughput: delegator fan-out can be large for big DReps. Until the chat dispatcher is
   rate-limited per channel (its own milestone ticket), site notices are written for all
   recipients and chat jobs queue behind the existing one-job-per-tick worker.

## Test cases

- Delegator of the voting DRep is told on each channel kept on; others are not (R1).
- With an answer: "voted against your answer" with rationale link, and "as you answered";
  without: plain (R2). Names and titles, with fallbacks (R3).
- Same vote delivered twice, or retried after a gateway failure: one notice (R4, R7).
- Changed vote: second notice for the new transaction (R4).
- Rollback removes unread notices and unsent chat jobs (R5).
- Vote first processed after 30 minutes: recorded, no notice (R6).
- Preference off for a channel: no notice or job there.
- Real PostgreSQL, gateway reads stubbed; renderer covered by `voting-center-notices.spec.ts`.

## Implementation notes

- `sourceResponseId` for an answer is `<survey tx>#<index>:<slot>:<tx index>:<response index>`,
  the chain position of the counted answer.
- The rationale anchor is read from the gateway `votes` route only when some recipient answered
  against the vote; until the gateway has indexed the vote transaction the vote stays pending
  (R7), so a lagging gateway delays, and past R6's window drops, the notice.
- One live delegation read per known delegator per run, shared by the whole batch. A delegator
  who cannot be read is counted and fails the run, and the others are told. The vote stays
  pending for that delegator until five minutes after its block; after that it is finished
  without them, so older votes never block newer ones. When no delegator can be read, every
  pending vote waits for the next run.

## One message per vote per chat (22 December 2026)

Jobs are queued per identity (role and credential), so one Discord, Telegram or Signal account
linked from two identities got the same vote twice, and a third time when one of them also
delegated to the DRep. Each delivery tick now drops unsent repeats before claiming:

- the same followed vote, or the same notice in the same words, goes to a chat once, however
  many identities link it;
- a delegator notice replaces the followed-vote message for that vote. Delegator notices that
  differ (two wallets that answered differently) are all sent;
- a followed-vote message waits up to two minutes for the delegator decision, only when the chat
  is linked by a delegator who keeps `delegated-drep-vote` on for that channel. If the decision
  takes longer, both can arrive.

The site inbox stays per identity. A job parked after its last attempt does not count as told.
When two DReps vote on one action in the same transaction, the delegator notice does not name
which one it covers, so the followed-vote message is kept.
