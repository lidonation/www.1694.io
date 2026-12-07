# Wallet links by transaction: script return addresses (#520)

Implements [#520](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/520)
on `release/2.0.0`: steps 4 and 5 of [spec 17 section 8.2](../specs/ui-ux/17-entities.md#82-the-flow),
the transaction of [section 8.4](../specs/ui-ux/17-entities.md#84-the-transaction-of-a-script-address)
and requirements 8 to 10, on top of the wallet-link API of [#516](516-entity-wallet-links.md).
What is accepted is exactly what [#519](519-preview-proof/README.md) proved on Preview.
1694.io only reads the chain: it never builds, signs or submits anything.

## Routes

Manager routes keep #516's guard: an approved claimant of the entity, or the same 404.

| Route                                                     | Request / response                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /entities/:slug/wallet-links/transaction/cost`      | `{action}`. A script return address only (`method_not_offered` for a key address). `feeLovelace` `181385`, `depositLovelace` `2000000` when the reward account is not registered (else `null`), `chargeLovelace` `0`, `rewardAccount`, `kind`, `confirmations`. `503 chain_unavailable` when the account cannot be read, `503 method_unavailable` on a network with no approved depth (mainnet, until `WALLET_LINK_MAINNET_CONFIRMATIONS` is set). Writes nothing. |
| `POST /entities/:slug/wallet-links/transaction/challenge` | `{action}`. The same checks, then a new attempt: `challengeId`, `metadata` (`{"1694":{"entity","action":[hash,index],"nonce"}}`, 128-bit nonce), `issuedAt`, `expiresAt` (7 days), `cost`, `confirmations`. At most five open transaction challenges per entity (`429 too_many_challenges`); none while a transaction for that action is found or waiting for a person (`409 proof_in_progress`).                                                                  |
| `GET /entities/:slug/wallet-links`                        | As #516, plus `transaction` on a transaction attempt: its `metadata`, `txHash`, `blockHeight`, `blockTime`, `depth`, `confirmations` and the three `steps` (`found`, `authorised`, `deep`). Found but not yet deep reads `proof_pending`; a Plutus link waiting reads `waiting_for_person`; refusals read `proof_failed` with `failure`, and `reason` for a reviewer's refusal.                                                                                    |
| `GET /entity-review/plutus`                               | Reviewer allow-list. Plutus links waiting, oldest first (at most 100): entity, action (title, id, return address), transaction (hash, index in block, block, time, metadata), script (hash, Plutus version, size, CBOR as on chain, explorer link), issued and found times.                                                                                                                                                                                        |
| `GET /entity-review/plutus/:id`                           | One item, same shape.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /entity-review/plutus/:id/decision`                 | `{decision:"publish"}` or `{decision:"refuse",reason}` (422 without a reason). Publish: the link (`method` `transaction_reviewed`), the Record template `plutus_link_published` By The entity, `link_published` to each manager, and the private audit, in one transaction. Refuse: nothing public, `Proof failed` with the reason, `link_refused` to each manager, the audit. A second decision is `409`.                                                         |
| `GET /entity-review/queues`                               | Adds `plutus`, counted with the queue's own filter.                                                                                                                                                                                                                                                                                                                                                                                                                |

A native link is written by the watcher with the Record entry "Wallet linked by
transaction" By The entity; the public row shows the method as a transaction.

## The chain watcher

Queue `wallet-link-proof`, every two minutes (`queue-backend/src/wallet-link-proof`).
It reads nothing while no transaction challenge is open. Otherwise it reads the tip,
then up to five pages of 100 transactions under label `1694`, newest first, through the
queue's existing gateway client (request budget included). The DRep claim's text value
under the same label is never a candidate. For each candidate whose map names an open
nonce it reads `GET /txs/{hash}` and the full CBOR, and checks:

1. the CBOR is that transaction (its id), and label `1694` in its auxiliary data is
   exactly the three-key map: else `metadata_differs`;
2. the block time is within the challenge: else `before_challenge` / `after_expiry`;
3. the body withdraws from, vote-delegates, deregisters with refund (tag 8) or
   registers with deposit (tag 7) the return credential; the transaction is valid; and
   for a native script its own witness is present: else `not_authorised`.

A Plutus or not-yet-seen script takes its type from the gateway's `/scripts/{hash}`;
the reviewer's CBOR comes from `/scripts/{hash}/cbor`. If any read fails, nothing is
decided for that challenge and it is read again next run; a gateway without a
transaction's CBOR (404) is missing evidence. Every other challenge is still settled
in the same run, which then fails so the job shows the error. A found attempt is read again each run: gone while the
challenge lives returns it to `pending`; gone after expiry is `rolled_back`; moved to
another block re-checks the window and restarts the depth. At **432** successor blocks
on Preview (not counting the including block) a native script is linked; a Plutus
script moves to the review queue. Every write is guarded by the state it leaves, inside
a transaction that locks the entity first, and a link is unique per attempt: running
twice, concurrently or after a restart, makes at most one link per challenge.

## Data

Migration `1796424500000-EntityWalletLinkTransactions` extends
`entity_wallet_link_attempts` with the route, address kind, nonce (unique), reviewer
reason and the chain evidence (transaction, block, kind of proof, script hash, type,
size, CBOR, metadata, depth), adds the states `found` and `review` and the refusal
codes, and lets `entity_wallet_links.method` be `transaction` or
`transaction_reviewed`. Constraints keep found and review rows complete and a review
row a Plutus script with its CBOR.

## Decisions

- Only the four kinds #519 proved; pool delegation, legacy deregistration and combined
  certificates are refused as `not_authorised`. A native credential needs its witness
  in the witness set (a reference script was not proved).
- Mainnet offers no transaction route until a depth is configured.
- The fee shown is the largest #519 measured, not an estimate per transaction.
- The explorer link points at the transaction on Cardanoscan, where the script witness
  is shown; no script page path is verified.
- Not-yet-seen scripts (`unknown_script`) can answer a transaction challenge: the
  witness decides native (linked) or Plutus (review); otherwise `not_authorised`.

## Verification

`backend`: `entity-wallet-links.http.spec.ts` (PostgreSQL and Redis) and
`entity-wallet-links.spec.ts`. `queue-backend`: `wallet-link-proof.spec.ts` checks the
recorded #519 Preview transactions (four accepted, three lookalikes refused) and runs
the watcher against PostgreSQL: depth 431 not linked and 432 linked, two concurrent
runs and a restart make one link, rollback before and after expiry, unavailable evidence
(one unreadable transaction never holds up another challenge), and a Plutus script sent
to review with no link.
