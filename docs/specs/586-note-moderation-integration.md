# Voting Center note moderation (#586): quota integration

The product contract is [spec 23, section 3](ui-ux/23-voting-center-moderation-notices-checklist-export.md#3-moderation). This slice only implements the PostgreSQL quota gate. It does not expose a moderation API or UI.

Use the gate in the signal prepare path when [#577](577-delegator-signal.md) is wired. Resolve the stake credential, action and note presence on the server. Pass one action reference per public or sealed note and none for answers without notes. All notes in a batch must fit. Reserve quota with the durable prepare intent before publishing anything to IPFS; resume an existing intent without charging it again. Keep gateway checks, IPFS and wallet operations out of the database transaction.

For reports, validate the note and the reporter's audience first. Use the authenticated account ID for quota, not an input field. Check for an existing report and keep a unique note/account constraint; the quota event and successful insert must commit together. Do not return or log note content or keys through the quota gate.

The refusal is `429` with `code` and an ISO UTC `retryAt`. Render it in the reader's time zone. If more than one limit is crossed, prefer the action code and return the time at which the whole batch fits the current window. Quotas only cover writes through 1694.io, not other tools or direct on-chain responses.

Apply `1796425900000-VotingCenterNoteQuota` before attaching callers. Accepted writes remove expired rows for that actor; add scheduled cleanup for inactive actors before turning on production callers. The table stores actor identifiers, timestamps and action references only.

Wait for a maintained, verified CIP-179 response source and the [DRep-only note integration](579-sealed-notes.md) before exposing note reports, reviewer decisions, appeals or a private-note share. Do not authorize those actions using stale local index tables. The response itself must keep counting even when its note text and anchor are withheld by 1694.io.
