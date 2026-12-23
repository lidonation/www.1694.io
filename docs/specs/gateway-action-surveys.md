# Action surveys from the gateway and the chain

Amends [#574](574-cip179-survey-index.md), [#576](576-action-surveys.md) and
[remove-chain-sync](remove-chain-sync.md).

## Goal

CIP-179 surveys (polls) on governance actions are read only from the gateway's
`/api/v2/governance/surveys*` routes and the Cardano chain. The app keeps no
poll state: no survey index, no record of published definitions, no pending
batch and no reviewer pin. The platform survey publisher runs on Preview and
Mainnet.

## Requirements

### R1. No app poll state

- Drop `cip179_index_state`, `cip179_surveys`, `cip179_questions`,
  `cip179_responses`, `cip179_action_links`, `cip179_cancellations`,
  `cip179_payloads`, `voting_center_survey_definition`,
  `voting_center_survey_batch` and `voting_center_survey_pin` in one migration.
- Remove `POST /entity-review/action-surveys/pin` and the reviewer UI that calls
  it. A survey is attached to an action only by a CIP-179 link in the action's
  anchor or by the platform publisher.
- `source: 'pinned'` stays accepted where already-recorded votes are read, but
  nothing produces it.

### R2. Gateway survey reader

`GatewaySurveys` reads, through `BlockfrostService.readGatewayGovernance`:

| Need | Route |
| --- | --- |
| Surveys linked to an action | `surveys?action=<CIP-129 id>` |
| Surveys owned by the platform key | `surveys?owner=<56 hex>` |
| Questions of one survey | `surveys/{tx_hash}/{index}` |
| A credential's counted Stakeholder answers | `surveys/responses?credential_kind=&credential_hash=&role=3&counted=true` |
| One survey's counted Stakeholder answers (DRep queue) | `surveys/{tx_hash}/{index}/responses?role=3&counted=true` |

Lists are walked by `next_cursor` (`limit` 100) and a repeated cursor is an
error. Any gateway failure (`GatewayGovernanceUnavailable`) is logged with its
credential-free reason and reaches API clients as `503`, keeping the gateway
error as its `cause`; it never reads as "no survey". A provider deferral passes
through as its own `503`, and any other error escapes unchanged. The owner listing is shared by
concurrent callers and kept for 30 seconds, like the chain tip; a hash-checked
content document is kept by its hash, 8 MB in total.

### R3. Linked surveys

An action's linked survey is the survey whose `linked_actions` entry for that
action (matched by `tx_hash` and `index`) is `valid`. If several are valid,
none is used. Candidate rules stay as in #576: valid, uncancelled, spec version
5, public (`submission_mode` 0), `end_epoch` equal to the action expiry, one
single-choice (`type_tag` 1) question with three options mapping to
Yes/No/Abstain and no other required question.

Options come from the question's `options`. When they are `null`, the labels
come from the survey's content anchor: fetched with `MetadataFetcher`, accepted
only when its blake2b-256 hash equals `content_anchor.hash`, and read at
`questions[question_index].options`. A content document that cannot be fetched
or does not match leaves the action `anchor_pending`; the publisher waits
(as before) and the assignment omits that survey.

An action whose anchor declares `body.cip179` but which has no valid link is
not pending: the gateway reads the chain live, so the absence is final.

### R4. Platform surveys

A platform survey is identified on chain only:

- `owner` is the platform payment key hash, and
- `content_anchor.hash` equals blake2b-256 of `presentation(<tx hash>#<index>)`,
  the deterministic presentation document for that action, and
- `end_epoch` equals the action expiry.

`eligible_roles` tells the main definition (includes DRep or Stakeholder) from
the role extension (only SPO and CC roles). An action is `published` when any
owned survey matches it, valid or not, and has a usable platform survey only
when that survey is `valid` and not cancelled.

### R5. Publisher and its stored batches

The publisher is the queue-backend's `survey-publisher` job (#809): every 5
minutes, one run at a time across pods, never retried by BullMQ. The backend has
no publisher. A run that sends returns `{ txHash, surveys }`; one with nothing to
send succeeds with `skipped` and a reason; a provider, IPFS, signing or submission
error, or a stale gateway, fails the job. The CIDs of uploaded documents are kept
in Redis for 7 days under the document's hash, so either pod reuses them until
their batch is accepted. The rules both apps need are in
[`packages/action-surveys`](../../packages/action-surveys/README.md).

Each batch is a row in `voting_center_fee_transaction` with role `survey_batch`,
its input references and its TTL slot (#808). `SurveyPublisher` writes the row
under advisory lock `1694, 575` and commits it before it submits, so every
process sees the same batch. While a batch is in flight no process builds
another:

- in flight until the chain tip passes the TTL slot and the gateway's survey
  reads answer at a slot past it;
- the check runs again under the lock, so two processes cannot both send;
- the row is kept whatever the submission returns, because the batch may still
  land until its TTL;
- until a first batch is stored, a new process waits as if a batch with TTL
  `boot slot + 300` were in flight. This covers a batch sent by a release that
  kept it in memory.

A landed batch is then visible as owned surveys (R4), so the next run skips
those actions. Fee sponsorship and team votes read the inputs of an in-flight
batch from the same table as every other reservation, until its TTL. The
allowance counts by role and credential, so a `survey_batch` row never uses a
wallet's sponsored transactions.

The gateway survey read must be `current` (not `stale`) for the publisher to
build. Everything else in #576's publisher (grace window, TTL within the
epoch, 20 definitions per batch, IPFS upload of the presentation, warning on
landed but uncounted definitions) is unchanged.

### R6. Delegator signals

`readIndexedSignals` becomes `readSignals(surveys, gateway, address)`: the
credential's counted Stakeholder answers from the gateway, newest first, each
assigned to the action that its survey serves: each valid `linked_actions`
entry of the survey, or, for a survey owned by the platform key, the
`governanceActionId` of its hash-checked presentation document.
The snapshot is the envelope `slot`/`block_height` of that read; the existing
checks that later reads are not behind it stay.

### R7. Deployment

- Both deploy jobs pass the environment-scoped CI variable
  `VOTING_CENTER_WALLET_SECRET` → `backend.votingCenterWalletSecret`. The wallet
  Secret reaches the backend and the queue, and the queue publishes wherever it is
  set (#809); there is no separate switch. See
  [the runbook](../runbooks/survey-publishing.md). An unset secret name mounts
  nothing, so a deploy never waits on a Secret that does not exist yet.
- The Secret (key `payment-key`, the platform key in bech32) is created by hand
  in each namespace; it is never written by the chart or CI.
- On each network: create the Secret, fund the address and set
  `VOTING_CENTER_WALLET_SECRET`. Platform surveys are then recognised as ours and
  published from the queue.

## Test cases

1. Linked survey: an action whose gateway survey has a valid `linked_actions`
   entry and a Yes/No/Abstain question resolves to `source: 'linked'`.
2. Two valid linked surveys for one action yield no linked survey.
3. A linked survey with `options: null` uses hash-checked content labels; a
   hash mismatch leaves `anchor_pending` true.
4. A platform-owned valid survey whose content hash matches the action's
   presentation resolves to `source: 'platform'`; one with another action's
   hash is ignored.
5. An owned but invalid matching survey sets `published` without a platform
   survey (publisher warns, does not republish).
6. A gateway `503` on any survey read propagates (`503` to the client, a failed
   job in the publisher).
7. Publisher: after a submit, no new batch is built until the tip passes the
   TTL and the gateway survey read is past it; then actions now listed as owned
   are skipped.
8. Publisher on start waits one TTL before building when no batch is stored. A
   stored batch blocks a restarted or second process until it expires, also
   after a crash or failed submission, and two processes at once send one batch.
   Two queue workers triggered at once submit exactly one transaction, and a
   submission that timed out but landed is not published again.
9. Fee sponsorship and team votes exclude inputs of a survey batch held by
   another process; the batch does not reduce anyone's sponsored allowance.
10. Delegator signals map a counted answer to its action through a linked and
    through a platform survey; an uncounted answer is ignored.
11. Migration drops every table in R1.
12. Chart: a render with both values set mounts the Secret and enables
    publishing; a render without them mounts nothing (existing chart test).

### Poll activity feeds

Pulse and DRep Timeline consume `GET /api/v2/governance/surveys/activity` only when `CIP179_FEED_ACTIVITY=true` is set in the backend environment. Keep it unset or false until the deployed gateway supports the verified contract from [infrastructure #121](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/work_items/121). Enable on Preview first. Verify indexed publications and responses in Pulse and verify that a response appears only in the Timeline of the DRep its proven stake credential delegated to at submission, including a credential that subsequently changed delegation. Check both paging directions and that response data never includes the answer or proof. Disable the flag to revert to the pre-existing readers.
