# Your DRep replied: delegator reply notices (#773)

Extends [Voting Center notice delivery](587-voting-center-notices.md) and
[notice jobs](notice-jobs-queue.md). The grid row "Your DRep replies to your answer"
(`drep-reply`, delegators only) and the wording already existed; nothing produced the event.

A reply is the off-chain text a DRep posts on an action they voted on
([#588](../implementation/588-drep-replies.md)). The delegator's answer is their counted
Stakeholder answer to the action's CIP-179 survey.

## Requirements

- **R1** When a DRep posts a reply, each signed-in delegator who delegates to them now and has a
  counted answer to that action's survey gets one `DRepReplyPosted` notice, on every channel
  they keep on. Nobody else is told, and only current delegators of the author can still read
  the notice in the inbox.
- **R2** Removing a reply removes its inbox notices and unsent chat messages. A message already
  sent to a chat cannot be recalled.
- **R3** One notice per reply (`reply:<reply ID>`). Editing sends nothing new.
- **R4** A failed gateway read never loses or repeats a notice.
- **R5** Replies posted before the release are not announced.

## Design

1. `voting_center_drep_reply.delegators_done_at` marks a reply whose delegators were told. The
   migration marks existing replies done (R5). It also widens the notice key index to read
   notices, which removal deletes too (4).
2. The queue job `drep-reply-notices` runs every 15 seconds behind the `adder-notifications`
   pause switch. It reads the action's survey and its counted answers, then the live delegation
   of the signed-in delegators who answered, and writes the notices and the done mark in one
   transaction. The text is read in that transaction, so an edit or removal during the run
   counts.
3. What cannot be read is held for the next run and fails the job:
   - a delegator who answered but cannot be read holds the reply for one hour, while the others
     are told. When none of those who answered can be read, the reply waits up to 24 hours;
   - a survey that cannot be read holds the reply for 24 hours. A reply not told by then never is.
4. Removing a reply deletes it and its notices in one transaction, under the shared notification
   lock. Unlike a chain rollback it also deletes notices already read, because they quote a
   private text its author withdrew.

## Limits

- The survey is read from the open actions, as for
  [delegated votes](delegated-drep-vote-notices.md). The page offers no new reply on a closed
  action; one posted through the API, or still waiting when its action closes, tells nobody.
- Editing a reply does not change notices already written. They keep the first 120 characters as
  they were, and link to the current text.
- A chat message being sent at the moment of removal can still arrive.

## Tests

- `queue-backend/src/notices/drep-reply-notices.sql.spec.ts` (real PostgreSQL): who is told,
  overlapping runs, removal and edits during a run, outages, the window and the switches.
- `backend/src/voting-center/drep-reply.spec.ts` (real PostgreSQL): removal takes back notices,
  only the author can remove, and older replies stay quiet.
