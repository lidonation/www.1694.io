# Donor-name storage (#538)

## Scope and sources

Storage foundation for [#538](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/538), based on Analytics spec section 5.2 and the decisions approved on 3 December 2026 in #490. The existing treasury and entity tables from #476/#496 are dependencies. No controller, public response or UI changes. #539 owns challenge issuance, fresh stake-key verification, session/source authorization, challenge consumption, naming/removal endpoints and My donations. #540 resolves current profile/entity names and links and derives Last confirmed.

## Contract

`donation_donor_names` holds one historical proof per row, never display text. A row has exactly one `drep_profile_id` or `entity_id`, one signing method (`signed_message`, `signed_message_offline`), a finite `proved_at`, a nonempty `challenge_id`, and nullable removal time/reason. The live slot is `(network, reference, stake_address)`, enforced with a partial unique index. `epoch` and fixed `kind='donation'` support the existing treasury composite foreign key. No parent schema or history is rewritten.

The insertion trigger locks the donation and verifies stake-address membership in `paying_addresses`. Deposits not returned have no matching donation parent and cannot be named. More than one input with the same stake address still has one slot. Cryptographic validation and script/enterprise-address rejection belong to the proof boundary in #539, not this internal storage helper. A challenge is an opaque id, not a foreign key to login or DRep-claim challenges: the existing signer uses Redis, and one naming challenge may cover several donations.

`replaceDonorName(db, provedInput)` accepts only a previously verified naming proof. It locks the parent and source, ends the old live row with `replaced`, inserts a new row and commits in one transaction. Validation/constraint failures roll back both operations. Parent locking serializes first inserts and concurrent replacements. A missing donation fails with `Donation not found`; a duplicate reference in different epochs fails as ambiguous and is never arbitrarily selected. A `proved_at` up to one minute ahead of database time is accepted for app/database clock skew and clamped to database time; anything later is rejected.

`removeDonorName(db, authenticatedWallet)` ends only that live slot with `removed_by_holder` and is idempotent. No naming signature is required. The caller must take the stake address from the authenticated holder, not an untrusted request body. These functions are internal, with no route that accepts arbitrary source pointers.

`readLiveDonorNames(db, network, reference)` returns only live pointers, method and proof date. No ended record, challenge id, removal date or reason is in that projection. It performs no age expiration and caches no display name. Resolve the pointer at reading time. Never expose the raw history table in a public response or Record.

## Claim ending

**Same-transaction database triggers**, not read-time repair. The DRep predicate matches `ownedProfileIds()`: undeleted profile, matching session stake address, nonempty `drep_bech32` and `voterId`. Signature updates/deletes end only rows whose naming stake no longer owns that profile; another completed signature for the same stake keeps it owned. Signature updates that leave `drepId`, `stakeKey`, `drep_bech32` and `voterId` unchanged (re-linking an existing signature) skip the trigger, so they neither lock the profile nor scan names. Soft-deleting the DRep ends all live names from it. Restoring/reclaiming does not revive historical names. Hard deletion of referenced profiles/entities or treasury rows is intentionally restricted by foreign keys to retain private history.

Entities currently expose `approved_claim_count`, not individual claim records. A transition to zero ends all live names from that entity. Reducing the count while another approved claim remains does not make the entity unclaimed. The future claims API must maintain this authoritative state in its withdrawal/revocation transaction; this ticket does not invent an alternate claim model. Source-row locks order replacement consistently with claim-ending triggers, including concurrent reproof/revocation. Query indexes cover live wallet, DRep and entity lookups.

## Local verification and operations

The SQL suite applies the migration after populated treasury history, uses the real treasury/entity migrations, and checks exclusivity, eligibility, provenance, network/wallet isolation, replacement rollback, concurrent writers, claim ending/rollback and migration down/up. Tests use an isolated schema and a disposable PostgreSQL database. Set `QUOTA_TEST_DB_URL` to that disposable database, then run `pnpm test src/treasury/donation-donor-names.sql.spec.ts --maxWorkers=6` from `backend`.

Migration `1796420000000` is discovered by existing TypeORM globs and runs transactionally through the normal migration hook. No new dependency or environment setting. Rollback drops only the new table/functions/triggers; it discards donor-name history, not treasury history. Do not roll back after public naming without reviewing that history-loss consequence. Routine release deployment remains a human action (`app-preview`; `production` after promotion to main), and a smoke check should inspect the new table/indexes and claim-ending behavior. No deployment performed here.

## Guidance provenance

Read ticket and linked work-item bodies/comments; current Analytics/wallet/entity specs; root README, AGENTS, CLAUDE, CONTRIBUTING; backend README; release dependency/stack decisions; existing treasury/profile-owner/entity code, tests, migration and CI patterns. The referenced `.claude/docs` constitution/spec directory is absent, as already documented in the release dependency baseline. The checked-in `docs/specs` convention is authoritative here. No additional applicable adjacent `.spec` was found.
