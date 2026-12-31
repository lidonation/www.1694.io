# Entity claims API (#508)

Claims belong to the authenticated cookie session's stake address, not to an
address, a wallet proof or a proposed manager supplied in a request. Signing in
does not show that an account represents an organisation. More than one account
can hold an approved claim on the same entity.

## Routes

Every response, including private-route errors, is `Cache-Control: no-store`.
Writes use the existing exact-Origin session protection.

| Method | Route                                                        | Access and result                                                                                                                                                                           |
| ------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/entities/:slug/claims/code`                                | Session. Stable code for this account/entity, expires after 24 hours.                                                                                                                       |
| POST   | `/entities/:slug/claims`                                     | Session. Submit the code and the private form below.                                                                                                                                        |
| GET    | `/entity-claims/:id`                                         | Claimant only. Other accounts receive 404.                                                                                                                                                  |
| POST   | `/entity-claims/:id/resend`                                  | Claimant only, unconfirmed submitted claims only. Invalidates the previous link on successful delivery.                                                                                     |
| POST   | `/entity-claims/:id/confirm`                                 | Bearer email link. `{token}`; no wallet/session required. Single use and claim-bound, expires after 24 hours.                                                                               |
| GET    | `/entities/:slug/me`                                         | Optional session. See the response below.                                                                                                                                                   |
| GET    | `/entity-review/claims`                                      | Existing reviewer allow-list. Confirmed open claims only, bounded `page`/`pageSize`, returned as the entity page shape (`data`, `totalItems`, `currentPage`, `itemsPerPage`, `totalPages`). |
| GET    | `/entity-review/claims/:id`                                  | Reviewer. Confirmed claims only, including completed claims.                                                                                                                                |
| POST   | `/entity-review/claims/:id/decide`                           | Reviewer. `{decision: "start_review"}`, `{decision: "approve"}` or `{decision: "decline", reason}`.                                                                                         |
| POST   | `/entities/:slug/managers/me/leave`                          | Session, approved claim on this entity. Stops managing (#616). Anyone else receives 404.                                                                                                    |
| POST   | `/entity-review/entities/:entityId/managers/:claimId/remove` | Reviewer. `{reason}`, required (422 without it). Removes a manager (#616).                                                                                                                  |
| GET    | `/entity-review/entities?q=&page=&pageSize=`                 | Reviewer. The Entities look-up: the directory's name search, each row the entity, links in force and what waits (`claims`, `changes`) (#616).                                               |
| GET    | `/entity-review/entities/:slug`                              | Reviewer. One entity: links in force (the public row, with its id), ended links, managers by claim id, governance actions tied on this network with their basis (#616).                     |
| GET    | `/entity-review/entities/:slug/merge?with=<slug>`            | Reviewer. Both entries side by side, the slug the page proposes keeps and what blocks the merge (#621).                                                                                     |
| POST   | `/entity-review/entities/:slug/merge`                        | Reviewer. `{into}`: `:slug` goes into `into`. 422 for one entry twice, 409 once either was merged or while a blocker is left (#621).                                                        |

The private form is `code`, `name`, `role`, `email`, `publishedCodeUrl`, optional
`note`, and `authorised: true`. Unknown properties are discarded. Text is bounded,
links must use HTTPS without credentials, and email must exactly match the
published website's hostname (ignoring a leading `www.`). Subdomains are not
silently treated as the same domain. Without a website, a nonblank note is
required and a reviewer must decide how the organisation can be checked. The
server never fetches a claimant's evidence URL or treats the code as approval.

`/me` returns `{state, claimPending, ...}`. State is `not_signed_in`,
`no_claim`, `claim`, `manager`, `managed_by_another` or `no_longer_manager`. An
own `claim` includes its status (`submitted`, `in_review`, `approved`,
`declined`), private form, submission/confirmation/review/decision dates and
decline reason. An approved claim takes precedence over any older attempt.
Other people's claims never appear. The `claimPending` flag means at least one
confirmed open claim; unconfirmed email does not tell visitors that a person is
checking it.

A `manager` also gets `managers` (each with name, role, `since` and `you`),
`claimWaitingSince` (when another account's confirmed claim was sent, never who
sent it) and `secondManager` (the newest manager approved after this one, with
name, role and `since`, or null). A manager Lido Nation removed gets
`no_longer_manager` with `removedAt` and the reviewer's `reason` until the
account starts a new claim; a manager who stopped reads the profile as any
other account (`no_claim` or `managed_by_another`).

The profile page (#620) fails closed on a `manager` answer without exactly one
`you` among `managers`, or a `no_longer_manager` answer without its reason. After
`POST /entities/:slug/managers/me/leave` it re-reads `/me` and the public profile
and shows whatever the server answers next; it never keeps the old manager answer.

Only an approved claim grants management. Approval increments the entity's
manager count, changes its generated status, and adds a public `Claim approved`
Record signed `Lido Nation`, never a person's name. Start-review and decline
records are excluded by the existing public Record allow-list. Each transition
and its private reviewer audit commit atomically. Duplicate/final decisions
return 409; a decline requires the reviewer's nonblank reason. No review ETA is
stored or returned.

## Ending a manager (#616)

An approved claim ends (`state: ended`, with `ended_at`, `ended_by` and, for a
removal only, `end_reason`) when its manager stops (`The entity`) or a reviewer
removes them (`Lido Nation`). One transaction locks the entity before the
claim, as approval does, ends the claim, decrements the manager count, writes
the Record entry and queues the messages; if the message cannot be queued,
nothing changes. The ended account loses Edit details and Linked wallets on its
next request and may claim again.

| Ending                   | Record entry (By)                    | Who is told                                                                                            |
| ------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Removed, others remain   | `manager_removed` (Lido Nation)      | The removed manager (`manager_removed`, with the reason); each other manager (`manager_removed_other`) |
| Stopped, others remain   | `manager_stopped` (The entity)       | Each other manager (`manager_stopped_other`)                                                           |
| The last manager removed | `last_manager_removed` (Lido Nation) | The removed manager (`manager_removed`)                                                                |
| The last manager stopped | `last_manager_stopped` (The entity)  | The manager who stopped (`last_manager_stopped`)                                                       |

The Record never names who; the reviewer is kept in the private review audit
(`manager_removed` or `last_manager_removed`, with the reason and the claim id).
When the count reaches 0 the profile is Not claimed: wallet links stay in force
and public until withdrawn or revoked, the `donation_donor_entity_ended`
trigger removes the entity's donor names, changes waiting are declined with
"No one manages this profile now" (spec 18 section 6.3), claims waiting stay in
the queue, and anyone may claim again.

## Limits and failure behaviour

Database advisory locks serialize account counters across replicas. Code issuance
and submissions each allow five attempts per account per 60 seconds. Initial
mail and resend share one email attempt per account per 60 seconds, including
SMTP failures. Confirmations compare the claim id, hash of a random 256-bit
token, expiry and unconfirmed state in one update. No token is returned in a
claim response or stored in plaintext.

Submission and resend hold the write transaction until the bounded SMTP attempt
finishes. A submission takes a per-account, per-entity advisory lock and sends
the email before it consumes the code or inserts the claim, so the entity row is
never locked during SMTP and other accounts, reviewers and donation naming are
not blocked. On failure, nothing is written and the code stays valid; a failed
resend preserves the old token. The independently committed email counter does
not roll back. SMTP may accept a message and then lose the connection before
acknowledging it; in that case its link may be unavailable and the claimant must
retry. The service never claims that an unacknowledged message was sent.

## Delivery gate and handoff

No mail is enabled by this change. A human must approve the exact v1 text in
`backend/src/entity-claims/claim-mail-copy.ts`, resolve the sender discrepancy
with #495, and provide these nonsecret backend runtime settings:

- `CLAIM_MAIL_ENABLED=true`
- `CLAIM_MAIL_TEXT_APPROVED=v1` approves English. Append `de:v1`, `ja:v1`,
  `sw:v1`, `vi:v1` or `zh:v1` as comma-separated entries only after the
  exact subject and body for that locale have been approved. The locale is
  saved at claim submission and reused on resend. If its wording is not
  approved, the service uses the approved English copy.
- `CLAIM_MAIL_CONFIRM_URL`: an HTTPS frontend page URL, no query or fragment

The existing SMTP Secret supplies `CLAIM_MAIL_FROM_ADDRESS`, `CLAIM_MAIL_SMTP_HOST`,
`CLAIM_MAIL_SMTP_PORT`, `CLAIM_MAIL_SMTP_USER`, `CLAIM_MAIL_SMTP_PASSWORD`.
Preview and Preprod accept only Mailtrap's sandbox host. Mainnet can use Mailtrap's
sandbox or live SMTP host. STARTTLS and certificate validation are mandatory.
No recipients, tokens or SMTP error details are logged.

The ticket requires `hello@1694.io`; merged #495 config instead supplies
`1694@postmaster.2lovelaces.io`. The service honors the configured From address,
falling back to `hello@1694.io` only when unset. There is deliberately no Reply-To
until a monitored mailbox is verified. No sender, DNS, Secret or deployment is
changed here, and no real mail was sent during development.

The confirmation page is frontend work (#512). It must read `claimId` and `token`
from the email link's fragment, remove the fragment from browser history, and
POST the token to the API with the site's Origin. Do not copy tokens into query
strings, analytics, logs or referrers. A GET request never confirms a claim, so
mail preview scanners cannot consume the link. Do not enable delivery before
this page exists. Reviewer UI belongs to #510; profile band to #511; wallet proof
and wallet linking are outside this API.

## Local verification

Use Node 26.13.1 and pnpm 12.21.0. The isolated claim HTTP test creates and drops
its own random PostgreSQL schema. It refuses to run without an explicitly
provided test database URL. `test_cardano_quota` supplies its disposable CI
PostgreSQL URL and runs the same test automatically.

```sh
pnpm --dir backend exec vitest run src/entity-claims
pnpm --dir backend exec vitest run --config test/vitest-e2e.config.mts test/entity-claims.e2e-spec.ts
pnpm --dir backend typecheck
pnpm --dir backend lint
pnpm --dir backend build
```

For the HTTP command, set `ENTITIES_TEST_DATABASE_URL` (or `QUOTA_TEST_DB_URL`) to
a disposable local PostgreSQL database. Never point it at a deployment database.
The append-only `EntityClaims1796422000000` migration creates only claim tables
and indexes; its `down()` removes those tables without changing entity records.

## Governance-action tie requests (#617)

These routes are private and send `Cache-Control: no-store`. The API reads
indexed actions from the deployment's Cardano network. It does not open or
fetch submitted evidence links.

| Method and route | Input and response |
| --- | --- |
| `POST /entities/:slug/tie-requests` | An approved manager sends `{actionId, statement, evidenceUrl?}`. `actionId` is a CIP-129 ID or a transaction-hash reference; the UI can extract it from a 1694.io URL. Evidence is optional and must be an `https://` URL without credentials. Returns `201 {id, submittedAt, action: {ref, id, title}}`. |
| `GET /entities/:slug/tie-requests` | An approved manager gets the entity's open requests, with the same fields as the submission receipt, oldest first (up to 100). |
| `GET /entity-review/ties` | The first 100 open requests on the reviewer's network, oldest first. Each row has the receipt fields, `entity`, `statement`, `evidenceUrl`, `action.kind`, `action.submittedAt`, `action.authors`, `action.tiedEntities` and `chain: {returnAddress, linkInForce}`. |
| `GET /entity-review/ties/:id` | Reads one open item with the same fields. `action.tiedEntities` is empty if no live tie exists. A linked return address identifies who receives the deposit, not the action's author. |
| `POST /entity-review/ties/:id/decision` | `{decision: 'tie' \| 'refuse', reason?}`. Returns `200 {recordId}`: a Record ID after tying, or `null` after refusal. A refusal needs a nonblank reason (`422`). |
| `POST /entity-review/entities/:entityId/actions/:actionRef/untie` | `{reason}`. Pass a CIP-129 ID or an encoded `hash%23index`. Returns `200 {recordId}`. A missing/blank reason is `422`; a missing live tie is `404`. |

Submitting an action not indexed on this network gives `404`. Submitting an
already tied action or one with an open request on this entity gives `409`.
Submissions have the same five-attempt, one-minute budget as claims, with a
separate counter per account. Reviewer routes answer `404` to anyone off the
allowlist. `GET /entity-review/queues` and the Entities look-up's `waiting`
object both include `ties`.

Tie approval and untie write the public Record, the private reviewer audit and
the outbox in one transaction. Refusal writes only the private audit and
outbox; the statement and evidence never enter the public Record. The outbox
uses the current managers; sending continues to follow the existing template
approval gate.

Untie stores an `entity_untied_actions` row for the entity, network and action.
The database stops ordinary writes from restoring it. Only approving a new
request clears the row and restores the tie in the same transaction. The
reviewer look-up returns `untiedActions` with `ref`, `id`, `title`, `untiedAt`
and `reason`. A proved wallet link remains public and unchanged; the untied
action is no longer offered for a new link. The existing generic reviewer tie
writes accept proposal targets only; the generic read still shows live ties.

The same routes also take requests about an entity's work: a missing repository or
app, or a wrong link to an award. See [Suggest missing work](specs/892-suggest-work.md).

## Merging two entries (#621)

`GET /entity-review/entities/:slug/merge?with=<slug>` returns `entries` (`:slug`
first): each with `entity`, `status`, `created` (`at`, `by`, `change`: its first
Record entry), `managers`, `actions` and `proposals` on this network, `groups`
and `linksInForce`; `proposedToStay`, the claimed entry's slug, else the older;
and `blockers`. `POST /entity-review/entities/:slug/merge` `{into}` answers
`200 {merged, into, mergedAt, recordId}`.

In one transaction, with both entities locked in id order: the `merged` Record
entry on the entry that stays, an `entity_merges` row, every tie and owned row
moved (a tie both have is kept once), both counts recomputed, a `merged`
message to each manager and an audit row (`merged`, "The same organisation was
listed twice"). Every slug look-up follows `entity_merges`, so the old address
redirects; the entry that went leaves the directory and the look-up, and its
Record entries appear, unchanged, in the Record of the entry that stays.

A blocker is a pair the merge will not decide: `claims` (one account with a
waiting claim on one entry and a waiting or approved claim on the other,
`claimIds`), `wallet_links` (a link in force on both for one action),
`untied_action` (tied on one, untied on the other) and `tie_requests` (an open
request on both), each with `network` and `actionRef`. The 409 body lists them.
One account approved on both keeps the earlier approval; the other claim ends
(`Lido Nation`). There is no route to undo a merge. See
`docs/implementation/621-merge-entries.md`.
