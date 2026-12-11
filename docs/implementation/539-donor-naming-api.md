# Donor naming API

Implements [#539](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/539)
on `release/2.0.0`, against [Analytics spec 11 §5.2](../specs/ui-ux/11-analytics.md#52-naming-the-donor-of-a-donation-490)
and the merged [#538 storage contract](538-donation-donor-names.md).
The UI, public donor lines and translations remain their own tickets. Nothing here
submits a transaction or deploys the application.

## Cookie-authenticated routes

Every route uses the existing JWT cookie guard and `Cache-Control: private, no-store`,
including guard/validation failures. Mutation requests also need the application's
existing allowed Origin. Identity, network and session are never request-body fields.

| Route                            | Request / response                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /donor-names/mine`          | Array of donation cards: `reference`, `transaction`, exact decimal lovelace `amount`, ISO `date`, `epoch`, `otherWallets`, `state`, `name`, `provedAt`. Empty for a nonpayer. Only `donation` movements qualify. Paying addresses group by stake address; no-stake addresses count separately by payment address.                                                                                                                                               |
| `GET /donor-names/names`         | Array of `{source,name,id,href}`. `source` is exactly `{drepProfileId: number}` or `{entityId: string}`; `href` is the public profile path the Treasury donor line links (DRep ID, or the entity's slug). DRep ownership uses `ownedProfileIds()`; entities require this account's approved claim, not just another manager's claim. Display names resolve from current indexed DRep metadata / entity details, with the identifier or entity slug as fallback. |
| `POST /donor-names/challenge`    | `{source,donations: [transactionHash,...]}`. 1–100 distinct lowercase 64-hex references. Returns `challengeId`, `stakeAddress`, `networkId`, exact English `message` and UTF-8 `dataHex`, `issuedAt`, `expiresAt`, and current `replacements` cards. No server session binding is exposed.                                                                                                                                                                      |
| `POST /donor-names`              | `{challengeId,signature,signatureKey,method?}`. COSE hex, bounded to 16 KiB per field; method defaults to `signed_message`, or is `signed_message_offline`. Returns named `donations` and `provedAt`. No source or donation list can be changed at verification.                                                                                                                                                                                                |
| `DELETE /donor-names/:reference` | No body or naming signature. 204 only when the authenticated stake address has a live name there; otherwise 404.                                                                                                                                                                                                                                                                                                                                                |

A live proof older than twelve calendar months reads `last_confirmed`, not invalid.
Removal returns a plain `no_name` card with null name/date and no public history.
`readLiveDonorNames()` immediately excludes removed/replaced records; the public
Treasury donor-line integration remains #540.

## Shared challenge extension for #516

[#516](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/516) was not
implemented on this baseline. The shared part is built **here**:

- `CardanoSignerService.createBoundChallenge()` stores an exact UTF-8 message with
  an independent random UUID, 128-bit nonce, issued time and ten-minute expiry.
- `getBoundChallenge()` checks purpose, expiry and the SHA-256 session-cookie
  fingerprint. A second login using the same stake key is a different session.
- `verifyAndConsume(input, binding)` reuses the existing CIP-8 verifier and atomic
  compare/delete. Its optional internal binding selects `donor_name` or
  `entity_wallet_link`; the public sign-in route never supplies one.
- Redis keys are deployment/network/purpose-separated from sign-in. A used marker
  survives for ten minutes to distinguish replay from expiry. Well-formed issuance attempts, including authorization refusals, use an
  atomic fixed-window quota of five challenges per session/purpose per minute.
- Entity wallet links should call these same methods with their own exact message
  and context, not add another signer or another challenge mechanism.

The naming text follows spec 11 §5.2.4, with one Donation line per requested hash,
without translating or abbreviating any signed field. Mainnet uses the prescribed
`https://www.1694.io` site; Preview names the Preview site and network explicitly.
Labels containing line/control characters cannot be embedded into a challenge.
The name remains a live source pointer, never a saved public name string.

Offline UI code reads the uploaded signing file into the same bounded JSON proof
object and posts it to the same endpoint; there is no alternate verification path.
Do not upload a seed phrase or private key. The server never stores the signature.

## Atomicity, refusals and audit

The verification transaction locks all selected donation parents in reference order,
checks paying-stake membership again, locks the source, then holds an approved
entity claim through commit and rechecks ownership before consuming the nonce.
Entity-before-claim locking matches claim review so the two operations cannot
deadlock by taking those locks in reverse order. The existing
replacement store joins that transaction through its `EntityManager`: nested writes
use savepoints, never independent commits. Failure of any insert rolls back every
name and replacement. Removal locks the same donation parent before updating the live slot,
so a replacement committed while removal waits cannot leave a new name behind.
If a database failure occurs **after** Redis consumption, the
challenge remains spent: request and sign a fresh challenge before retrying.

Refusal bodies carry `{code,message}`. Codes include `wallet_did_not_pay` (403),
`name_not_allowed` (403), `script_address` (400), `invalid_address` (400),
`wrong_network` (400), `wrong_session` (401), `another_address_signed` (401),
`challenge_expired` (401), `challenge_used` (401), `rate_limited` (429) and
`service_unavailable` (503). Schema failures use the normal field-level Zod body.
An absent/other-holder removal is indistinguishable as 404. A naming signature
cannot consume a login challenge, nor vice versa.

One structured audit log after each committed proof lists the session fingerprint,
challenge ID, donations and replacements. Removal logs its session fingerprint and
original proof ID. No signature, key, JWT cookie or confirmation token is logged.
Private proof/removal provenance remains in the existing storage table.

## Verification and release

`backend/src/donor-names/donor-names.http.spec.ts` uses real JWT guards, the real
module cache middleware, PostgreSQL migrations, Redis Lua and generated stake-key
signatures. It covers the full name/replace/offline/remove lifecycle, replay,
same-stake different-session isolation, changed signed fields, issuer authorization,
withdrawn entity permission, payer changes and full rollback of a failed batch.
Unit contracts cover exact English text, line injection and bounded malformed inputs;
the existing signer tests retain sign-in regression coverage and add bound-purpose,
script, expiry and concurrent-consumption checks.

Against **disposable local** PostgreSQL and Redis instances, set `QUOTA_TEST_DB_URL`
and `DONOR_NAMES_TEST_REDIS_URL`, then run:

```sh
cd backend
pnpm test src/donor-names src/auth/cardano-signer.service.spec.ts --maxWorkers=6
pnpm typecheck
pnpm exec eslint src/donor-names src/auth/cardano-signer.service.ts src/auth/cardano-signer.service.spec.ts --max-warnings=0
```

Full-suite integration tests also use the test database variables documented in
[the backend README](../../backend/README.md). Unit suites must not inherit deployment
`AUTH_NETWORK_ID`/`CARDANO_NETWORK`: some tests deliberately check unconfigured services.
Whole-app action tests expect Mainnet; the donor HTTP fixture configures Preview itself.
Use a separate migrated database for whole-app tests, not the schema-isolated unit database.

No new runtime dependency, migration, environment variable or secret is introduced.
The existing `CARDANO_NETWORK`, signer network/domain and cookie-session settings must
already match the deployment. Treasury data supports Mainnet and Preview; Preprod
is refused instead of reading another network's data. The routine `app-preview` and
`production` release jobs remain human-controlled. After the release deployment,
smoke-check name, replacement, signature-free removal and the private account list.
No remote CI was manually triggered or watched for this implementation.
