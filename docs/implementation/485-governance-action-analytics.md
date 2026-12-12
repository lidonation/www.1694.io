# Governance action analytics

The public read-only route `GET /analytics/governance-actions?from=N&to=N`
implements [the contract](../specs/485-governance-action-analytics.md). The response
has independently sourced `actions` and `depositsLocked` parts. Clients must
check each part's status/data and retain its source, reasons and through epoch.
`complete` means coverage through the requested epoch, not proof of chain sync.

The proposal query reads its successful all-proposals sync receipt and all
lifecycle projections in one PostgreSQL statement. Historical projections mask
future lifecycle events and reuse the list/record status precedence and expiry
boundary. `nowEpoch` is independent of historical period selection. End-of-epoch
voting excludes ratified waiting actions; outcome `live` includes them. Key
figures and timing medians derive from the same held proposal rows. Seven public
type slugs are reused without a second vocabulary. Info timing stays empty.

The other query reads the network-scoped treasury proposal-deposit pot and its
receipt, not proposal count multiplied by a deposit. It ignores income
reconciliation status, but never fills gaps with zeros or reads past its receipt.
Amounts are exact decimal lovelace strings. A missing source receipt or failed
query gives null data, not a fictional complete empty record.

No new migration, configuration, sync job or deployment is introduced. Complete
mainnet history depends on existing #412 normalization/all-proposals sync and
#476 treasury backfill. #491 owns the consuming tab and visual acceptance.

## Local verification method

Use Node/pnpm versions pinned by the repository. Run the new SQL/HTTP fixture
with `QUOTA_TEST_DB_URL` set to an isolated PostgreSQL instance; it creates only
temporary tables. Run all backend unit/SQL tests with the existing test database
variables pointing to that disposable instance, six workers. Leave
`CARDANO_NETWORK` unset for unit suites: legacy coverage tests exercise the
absence of that environment value, and fixtures configure their own networks.
Run backend E2E with an explicit test network and one worker because the
full-app fixtures share an application database.
Set the existing database/cache environment, a local test JWT and generated
session-encryption key, a test-only HTTPS `PDF_BASE_URL` and local allowed origin.
Never borrow deployed databases or production secrets for this verification.

Tests cover R1–R7, every action type, historical projections compared with list
classification, seeded cohort reconciliation, exact amounts beyond Number
precision, stale checkpoints, source failures, gaps, missing facts, invalid
inputs and receipt-horizon fallback. The response uses two fixed SQL reads;
the bounded period has at most 4096 epoch points and values are parameterized.

No remote CI is manually triggered or watched, and no deployment job is run by
this work.

## Inherited regression-test repair

The release baseline's pending-filter test counted every funding-group request
before search (including summary reads), then only the cycle-detail endpoint
after search. The deterministic one-versus-zero mismatch existed without this
API change. Both sides now measure that exact endpoint, retaining the mounted
content and no-refetch assertions. No frontend application behavior changed.
An initial concurrent frontend run also hit six test timeouts under host load;
the isolated diagnostic run passed all six without changing timeouts or tests.

The refreshed release also added a summary-page fixture that waited for a global
text match of 39, now present in both the figure and source tables. Its wait now
uses the named loaded-card heading and its existing complete card assertions. This
keeps asynchronous readiness tied to the intended content, not a non-unique
number. No assertion, timeout or product behavior was weakened.
