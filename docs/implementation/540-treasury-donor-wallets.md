# Treasury donor lines (#540)

## Contract and scope

[Issue #540](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/540) and [Analytics spec section 5.2](../specs/ui-ux/11-analytics.md#52-naming-the-donor-of-a-donation-490) define the public donation read model. This uses the storage and claim-ending triggers from #538 and the current source lookup from #539. No signing, claim, indexing or UI behavior changes.

Each donation replaces `donorName` with `wallets`. In paying-address order, addresses sharing a non-null stake address produce one entry with the first `address`, `additionalAddressCount`, and `stakeAddress`. Each address without a stake part is independent. A deposit not returned always has `wallets: []`.

Each wallet has `name: null` or `{text, kind, href, method, provedAt, lastConfirmed}`. `kind` is `drep` or `entity`; `method` is `signed_message` or `signed_message_offline`. Links use the current DRep identifier or canonical entity slug, with each path segment encoded. DRep metadata uses the naming API's current given-name/identifier fallback; an entity's current name falls back to its slug. `provedAt` is UTC ISO text. `lastConfirmed` uses the existing naming API's UTC calendar-year cutoff and is true strictly before that cutoff, not at exactly twelve months. Old proofs remain live.

The `cannotCarryName` value is `script`, `no_stake_key`, or null. Classification decodes the stored reward address locally, including Bech32 checksum and payload length. Malformed stored stake addresses fail closed as `no_stake_key`; they never publish a name. Script credentials never publish a name even if an inconsistent stored name exists.

The bounded treasury-history statement reads movement and name data in one PostgreSQL snapshot. Live rows are scoped by network, epoch, reference and stake address; removed/replaced history is never projected. Current claimed sources are required. No extra per-wallet application queries or chain calls are made. Claim-ending lifecycle remains the same-transaction storage triggers, not a second implementation here.

The public endpoint remains `Cache-Control: public, max-age=60`. It takes no reader/session argument and exposes no ownership flag, challenge, removed name or history. Client code compares the returned stake address with its own session. Profile changes and removals are visible on the next uncached read; an already cached public response may remain for its existing 60-second lifetime.

## Compatibility

`payingAddresses` stays for the 2.0.0 release because the existing Donations table and CSV export still consume it. Remove it in the following release only after both consumers have migrated to `wallets` (the donor-line UI is #541). The frontend type and Cypress fixture are updated here; no component is redesigned.

## Verification

- `analytics.spec.ts`: real PostgreSQL and HTTP grouping, current names and links, profile/entity rename, ended-name exclusion, network/epoch isolation, strict proof-age boundary, deposits, schema conformance and reader-independent public responses.
- `treasury-donor-wallets.spec.ts`: script/malformed fail-closed behavior, bounded generated grouping cases across both networks, and rejection of obsolete/private response fields.
- Existing donor-name storage tests continue to exercise claim ending, replacement and rollback. No migration is introduced here.

Use the existing disposable-database variables for the package suites; never point them at a shared or production database. The legacy `.claude/docs` constitution/spec paths mentioned in CLAUDE.md are absent in this checkout; the ticket and current `docs/specs` are the applicable specification.

## Release

Deploy with the ordinary release workflow after #538/#539. No new variable, secret or migration. Smoke-check a named and an unnamed donation and confirm that a profile rename is visible after the public cache lifetime. No deployment is performed by this change.
