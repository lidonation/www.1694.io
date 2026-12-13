# CIP-179 survey index (UI Build 15.1, #574)

> Superseded in part by [gateway-action-surveys](gateway-action-surveys.md): surveys are read from the gateway and the app keeps no poll state (no index, batches, definitions or pins).

The queue job `cip179-index` reads every [CIP-179](https://cips.cardano.org/cip/CIP-0179)
survey, response and cancellation from db-sync into 1694.io's tables. It decides,
for each response, whether it counts and why not. The Voting Center (#576, #577,
#580, #585, #594) reads these tables; this ticket adds no HTTP API.

Code: `queue-backend/src/cip179/`. Tables: migration `1796425200000-Cip179Surveys`.
Source decisions: [Voting Center spec](https://qm.2lovelaces.io/files?file=e8af59114a7e447b9f65f2e5ebf4c59d) section 8.

## What is read

| Need                                                          | db-sync source                                                                                                                                                                                                                      |
| :------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Definitions (tag 0), responses (tag 1), cancellations (tag 2) | `tx_metadata` key 17, decoded from `bytes` (never `json`, which loses byte strings, see #557)                                                                                                                                       |
| Note-key announcements                                        | `tx_metadata` key 16941                                                                                                                                                                                                             |
| Mechanism A proof                                             | `extra_key_witness` (required signers); native scripts from `script` (`timelock`) with the transaction's validity interval                                                                                                          |
| Mechanism B proof                                             | `voting_procedure` (`invalid IS NULL`) joined to `gov_action_proposal`, `drep_hash`, `pool_hash`, `committee_hash`                                                                                                                  |
| Roles                                                         | `drep_registration`, `pool_update`/`pool_retire`, `committee_registration`/`committee_de_registration`/`committee_member`/`epoch_state`, `stake_address`/`stake_registration`/`stake_deregistration`/`delegation`/`delegation_vote` |
| Chain position and rollbacks                                  | `block`, `tx` (transactions with `valid_contract = false` are skipped)                                                                                                                                                              |

Action links come from 1694.io's own `proposal_metadata`: only anchors whose hash
matched (`anchor_check = 'match'`), so the link is covered by the author's
witness. The survey's end epoch must equal `proposals.expiration_epoch`.

Schema version 5 is pinned. Every survey, question, response and cancellation row
stores `spec_version`; another declared version is stored as `unsupported_version`.

## Decisions per response

A response is excluded for the first reason that applies, in this order:

`malformed`, `unsupported_version`, `self_reference`, `survey_not_found`,
`survey_invalid`, `survey_cancelled`, `after_end_epoch`, `role_not_eligible`,
`answer_shape_mismatch`, `duplicate_question`, `unknown_question`,
`wrong_answer_tag`, `invalid_option`, `selection_count`, `numeric_out_of_range`,
`numeric_step`, `points_budget`, `rating_out_of_scale`, `rating_incomplete`,
`missing_required`, `no_proof`, `role_not_held`, `sealed_not_revealed`,
`role_lost_at_end_epoch`.

- **Proof.** Mechanism B (`vote_binding`) when the transaction votes on an action
  validly linked to the survey with the response credential in the claimed role;
  otherwise mechanism A (`required_signers` or `native_script`). A Plutus-script
  credential has no mechanism A path.
- **Roles at inclusion** use certificates up to and including the response
  transaction: DRep registered (newest registration or retirement); SPO pool
  registered and not retired; CC hot credential is a cold key's newest
  authorization, not resigned, and the cold key sits on the committee in force
  (`epoch_state`) with an expiry at or after that epoch; Stakeholder registered
  and delegated to a pool or a DRep since; Keyholder needs only the proof.
  1694.io's own rule that a signal counts only for wallets delegated to a real
  DRep stays in the Voting Center tickets.
- **End epoch.** Once the index has read into `end_epoch + 1` (its cursor, not
  db-sync's tip, so a backfill never finalizes a survey before its responses
  are stored), every response's role is checked again as of the last
  transaction of the end epoch, and the survey is marked `final`. Before that,
  decisions are `provisional`.
- **Sealed surveys.** Timelock ciphertexts are stored and checked for proof and
  role, then excluded as `sealed_not_revealed`. Decrypting them is later work.
- **Newest wins.** Among counted responses per survey, role and credential, the
  newest by (slot, position in block, position in payload) has `is_latest`.
- **Cancellations** count when the cancelling transaction proves the survey
  owner (mechanism A) no later than the end epoch; a cancelled survey counts none
  of its responses.
- **Surveys** are invalid when malformed, another version, with roles outside
  0 to 4, with impossible question constraints (an option count without the
  external document), an end epoch not after the definition's epoch, or no owner
  proof.
- **External document** (step 13): fetched through the API's safe anchor fetcher
  after the run's transaction commits (at most 5 per run; an unreachable one is
  retried after an hour), hash-checked and stored in `content_json`; tallies
  never depend on it.

## Rollbacks and cursor

The cursor is the last db-sync transaction id read, with its block hash. If that
block is gone, rows from blocks db-sync no longer has (searched 129,600 slots
back, mainnet's 3k/f) are deleted, the surveys they touched are recomputed, and
reading restarts from that depth. Surveys finalised in the last two epochs are
re-checked. Rows read from a block that db-sync drops while the run is still
reading are deleted before the run ends. The cursor is taken before that check,
so if db-sync drops the cursor's block afterwards, the next run finds it missing
and rolls back as above. Each run is one database transaction under an advisory
lock, so a failed run leaves nothing half-applied. Each run reads at most 25
windows of 200,000 transaction ids, so a backfill spreads over runs.

## Note-key announcements (for #578)

Label **16941** (unregistered; 1694 is used by wallet-link challenges, #520). One
announcement per transaction, a CBOR map with ascending integer keys:

```cddl
note_key_announcement = {
  0 => 1,                       ; format version
  1 => credential,              ; the DRep credential, [0, key hash] or [1, script hash]
  2 => bytes .size 32,          ; X25519 public key
  3 => uint .gt 0,              ; key version, 2 after the first rotation
}
```

It is valid when the credential is proven by mechanism A and is a registered
DRep at that transaction. The newest valid announcement per credential has
`is_latest`; older ones stay so notes sealed to an earlier key version can be
opened.

## Configuration and go-live

- `CIP179_INDEX_ENABLED=true` on the queue service. Off by default.
- Reuses `VOTER_HISTORY_DBSYNC_URL`, `VOTER_HISTORY_NETWORK`,
  `VOTER_HISTORY_DBSYNC_COMPLETE` and `CARDANO_NETWORK` (the queue pods already
  receive the backend secrets).
- Optional `CIP179_INDEX_START_SLOT` to skip history before version 5.
- The read-only db-sync role needs `SELECT` on: `meta`, `block`, `tx`,
  `tx_metadata`, `extra_key_witness`, `script`, `voting_procedure`,
  `gov_action_proposal`, `drep_hash`, `drep_registration`, `pool_hash`,
  `pool_update`, `pool_retire`, `committee_hash`, `committee_registration`,
  `committee_de_registration`, `committee_member`, `epoch_state`,
  `stake_address`, `stake_registration`, `stake_deregistration`, `delegation`,
  `delegation_vote`.
