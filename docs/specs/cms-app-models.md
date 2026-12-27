# CMS collections for the app database models

Operators can browse every model the app owns as a native Payload collection, with the same admin lists, search, filters, sorting and document pages as the CMS's own content. Collections are grouped by area in the navigation, following the `www.2lovelaces.com` CMS.

The app stays the only writer. In `www.2lovelaces.com` the CMS owns its database; here TypeORM owns the schema, and the API enforces wallet proofs, review rules and event history that a direct write would skip. So these collections read the app database live and never write to it. Nothing is copied into the CMS database and no CMS migration is added.

This extends [cms-external-models](cms-external-models.md), whose gateway and off-chain views stay as they are.

## Requirements

### R1. Coverage

- Every table in the app database is listed once in `cms/src/app-models/registry.ts`: as a model, as a chain table, or as migration bookkeeping.
- Chain tables are not collections. They stop updating and are dropped by [remove-chain-sync](remove-chain-sync.md) R6; the External models view reads that data from the gateway.
- Migration bookkeeping (`migrations`, `constitution_retry_*`, `upload_legacy_*`) is not a model.
- `cms/src/app-models/schema.json` records the tables and columns. A backend test applies every migration to an empty database and fails when that file is out of date, so a migration cannot silently leave the CMS behind.

### R2. Access

- Only the Operator role can read the collections. They are hidden from everyone else, and from Operators when the app database is not configured.
- Create, update and delete are refused by collection access and again by the database adapter. The login itself is read-only.

### R3. Withheld columns

The CMS never selects these columns, and the database login has no grant on them:

- secrets: tokens, sealed keys, nonces (and wallet-link metadata, which repeats one), confirmation hashes, witnesses, unsigned transactions and invitation ids;
- contact details: email addresses, claimant names, chat and push account ids;
- unpublished text: note and comment text, notification text, ballot choices and rationales in progress, team drafts, survey answers in progress, proposed profile changes;
- text the app keeps between a person and the reviewer: what a claimant wrote, dispute text and outcomes, action-tie statements and reviewers' reasons;
- uploaded file names, storage keys and raw file bytes.

A test fails when an exposed column has a name that looks like a secret.

### R4. Reads

- The collections share the existing pool of at most 3 connections with a 5 s statement timeout.
- Values are always bound as parameters. Field names and operators come from an allowlist; anything else answers `400`.
- `int8` and `numeric` values are shown as text so lovelace amounts stay exact.
- A read returns at most 1,000 rows. A request without a limit gets the first 1,000 and the real total.
- A row is found by its primary key in that key's own type, so the lookup uses the index. An id of the wrong type answers `400`.
- A row's document id is its primary key. Composite keys are encoded. Tables without a usable key fall back to the row's physical position, which can change when the row is rewritten.
- If the database can't be reached or a grant is missing, the API answers `503` and Payload's list page stays empty. The message says which of the two it is. The CMS stays up.

## Test cases

1. Every table in `schema.json` appears in the registry exactly once, and the chain tables match remove-chain-sync R6.
2. An Operator can list and open a document in every collection with only the documented grants.
3. Editors, Publishers and anonymous requests get `403`. Writes by an Operator are refused.
4. Withheld columns are missing from responses, and selecting one with the CMS login fails.
5. Filters, sorting and paging work, including on composite keys, and unknown fields are refused.
6. The admin renders lists and documents for simple, composite-key and keyless models.
7. Running the grants skips and reports a column the app has not migrated, and fails when the login does not own the tables.
8. Migrating an empty database yields exactly the committed `schema.json`.

## Ops

Each CMS deploy runs the grants as a Helm hook Job (`cms-payload-app-grants`), once the new CMS pod is ready. In one transaction it revokes `cms_governance_ro`'s `SELECT` on these tables and grants the exposed columns back, so a column that becomes withheld stops being readable.

- The Job logs in as the app database owner, from CNPG's `<cluster>-app` Secret. The CMS pod keeps only the read-only login.
- Tables or columns the app has not migrated yet are skipped and named in the log, and the Job retries for about 10 minutes. If they are still missing, the deploy job fails; the CMS stays up and everything else is readable.
- If the login may not grant a table, nothing changes and the Job fails.

To run the grants by hand, run the output of this command on the app database as its owner:

```sh
cd cms && npm run -s app-models grants
```

No new chart value or Secret is needed: the Job uses the existing `externalDb` settings.
