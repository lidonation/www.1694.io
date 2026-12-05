# Entity wallet-link API

Implements [#516](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/516)
on `release/2.0.0`, against [spec 17 section 8](../specs/ui-ux/17-entities.md#8-linking-a-wallet-what-proves-what)
and the shared bound challenge built by [#539](539-donor-naming-api.md).
A link shows that, on the date shown, whoever answered held the keys of the stake
address a governance action's deposit returns to. It gives no permission, changes no
manager, no tie and no figure (requirements 3 and 12).

## Routes

Manager routes use the JWT cookie guard and `Cache-Control: private, no-store`.
Anyone without an **approved claim** on the entity gets the same 404 as an unknown
slug, before any proof is read. Mutations need the application's allowed Origin.

| Route                                                            | Request / response                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /entities/:slug/wallet-links/actions`                       | Governance actions the public record ties to the entity with a known return address: `action {ref,id,title}`, `stakeAddress`, `kind` (`key`, `native_script`, `plutus_script`, `unknown_script`), the one `route` (`signed_message`, `transaction`, `person`), `rewardAccount {registered,balance}` or `null` when the chain cannot be read, and `sharedWithActions`. |
| `POST /entities/:slug/wallet-links/challenge`                    | `{action:"<tx hash>#<index>"}`. Key return addresses only; a script address is refused (`script_address`) and is never issued a message. Returns `challengeId`, `stakeAddress`, `networkId`, the exact `message`, its UTF-8 `dataHex`, `issuedAt`, `expiresAt` (10 minutes).                                                                                          |
| `POST /entities/:slug/wallet-links`                              | `{challengeId,action,signature,signatureKey,method?}`; `method` is `signed_message` (default) or `signed_message_offline`. Returns the manager's row. Proving an action already linked refreshes its date: one link per entity and action.                                                                                                                            |
| `GET /entities/:slug/wallet-links`                               | Every link and each action's latest unproved attempt, in one of the seven states: `linked`, `last_confirmed`, `proof_pending`, `proof_failed` (with `failure`), `waiting_for_person`, `withdrawn`, `revoked` (with `endedAt` and `reason`).                                                                                                                           |
| `POST /entities/:slug/wallet-links/:id/withdraw`                 | `{reason}` (1–1000 characters, no control characters except line breaks).                                                                                                                                                                                                                                                                                             |
| `POST /entity-review/entities/:entityId/wallet-links/:id/revoke` | Reviewer allow-list only (hidden 404 otherwise). `{reason}`; private audit row in `entity_review_audit`.                                                                                                                                                                                                                                                              |

The public profile (`GET /entities/:slug`) returns links in force as `linkedWallets`:
`id`, `stakeAddress`, `action`, `method`, `state` (`linked` or `last_confirmed`),
`provedAt`, `sharedWithActions`. A proof older than 12 months reads `last_confirmed`.
The frontend parser maps this onto the existing `LinkedWallet` row.

## The challenge and the check

The message is spec 17 section 8.3, in English in every locale, one item a line, times
to the second, and is stored and compared byte for byte:

```
1694.io: control of a stake address
Site: https://www.1694.io            (Preview: https://preview.1694.io)
Network: Cardano mainnet
Entity: <name> (<entity id>)
Governance action: gov_action1…
Stake address: stake1…
Nonce: <128-bit hex>
Issued: <UTC>
Expires: <UTC + 10 minutes>
Sign this only on 1694.io.
```

Issuance and verification use `CardanoSignerService.createBoundChallenge()` /
`verifyAndConsume(input, {purpose:'entity_wallet_link'})`: a separate Redis namespace
from sign-in and donor naming, session-fingerprint binding, a five-per-minute quota
charged before eligibility is read, and atomic compare-and-delete. The proof is checked
against the stored bytes, the return address's key hash, the session, and the entity
and action named. A sign-in signature cannot answer a link challenge, nor the reverse.
Refusal codes: `another_address_signed`, `challenge_expired`, `challenge_used`,
`wrong_session`, `wrong_entity`, `wrong_action`, `script_address`, `rate_limited`,
`service_unavailable`. The first three mark the attempt Proof failed with that code; an
unanswered challenge past its expiry reads Proof failed, `challenge_expired`.

The verification transaction locks the entity, then holds the approved claim and the
attempt, consumes the nonce, and only then locks any live link: the same
entity-before-claim order as claim review. A database failure after consumption burns the nonce; issue a new one.

## Chain read

`WalletLinkChain` reads through the existing `BlockfrostService` (the internal Cardano
gateway in deployment): the reward credential from the address itself, the script type
from `/scripts/{hash}` (`timelock` = native, `plutusV*` = Plutus, not yet on chain =
`unknown_script`, sent to a person), and registration and withdrawable balance from
`/accounts/{stake}` (an unseen account is unregistered with ₳ 0). Script types are cached
for the process; account reads for 60 seconds; each address is read once per request,
six at a time. A failed script read refuses the list (503) rather than guessing a route.

## Storage and Record

Migration `1796424000000-EntityWalletLinks` adds `entity_wallet_link_attempts`,
`entity_wallet_links` (one link in force per entity, network and action) and a nullable
public `reason` on `entity_records`. `1796424100000-ProposalReturnAddressIndex` indexes
`proposals.return_stake_address` for the shared-address count, built concurrently
outside a transaction so `proposals` is never write-locked. `entities.active_wallet_link_count`
changes in the same transaction as each link made, withdrawn or revoked.

Record templates: `Wallet linked by signed message`, `Wallet linked by signed message,
signed offline` (The entity); `Wallet link withdrawn` (The entity) and `Wallet link
revoked` (Lido Nation) with the reason as written, which spec 17 publishes and never
translates. The frontend Record parser and its six locales carry the four templates.

## Not in this ticket

The script route (cost first, the metadata challenge, finding the transaction, Plutus
review creating `waiting_for_person`) is #520, after the Preview proof of #519. The
Linked wallets tab and the signing dialogs, including reading an offline signing file
into the proof object, are #517 and #518.

## Verification

Against disposable local PostgreSQL and Redis, from `backend/`:

```sh
QUOTA_TEST_DB_URL=postgres://… DONOR_NAMES_TEST_REDIS_URL=redis://… \
  pnpm test src/entity-wallet-links --maxWorkers=6
ENTITIES_TEST_DATABASE_URL=postgres://… pnpm test:e2e test/entity-profile.e2e-spec.ts
```

No new runtime dependency, environment variable or secret. After deployment, smoke-check
linking a Preview key address end to end, withdrawing it, and the profile and Record.
