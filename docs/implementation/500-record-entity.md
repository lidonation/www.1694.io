# Entity attribution on records (#500)

## Contract

Target `release/2.0.0`. Sources: ticket #500 and every discussion, linked #496,
#414, #372, #506 and parent #364; spec 17 sections 8.1, 9, 15.2, 18 and 19;
existing registry and proposal/action implementation records. Read root
AGENTS/CLAUDE, README, CONTRIBUTING, backend README, dependency/stack decisions,
CI and affected contracts. The bounded clean-checkout, hidden/ignored and parent
search found no `.spec` or referenced `.claude/docs` constitution/spec directory.
The merged specifications and ticket supply the applicable requirements.

Governance records populate the existing `identity.entity` slot. Proposal records
add `entity` at record level. Both always emit the key, either null or:

```ts
{
  slug: string;
  name: string;
  status: 'unclaimed' | 'claimed' | 'claimed_wallet_linked';
  logo: { light: string; dark: string; icon: string | null; permission: string } | null;
  tie: {
    basis: 'action_metadata' | 'public_record' | 'lido_nation';
    recordedOn: string; // calendar date, YYYY-MM-DD
  };
}
```

Only public identity and attribution fields leave the reader. Logo paths remain
local catalogue assets and a nonempty permission statement is required; absent
logos remain null. Names and status are current registry values, not wallet
control, submission, endorsement or an authentication grant. Private claims,
link proofs, contact information and evidence notes are not returned.

## Lookup decisions

- Governance ties use configured `CARDANO_NETWORK` and the resolved canonical
  hash/index, regardless of CIP-129, bare hash or encoded hash/index input.
- Proposal ties use that network, canonical record ID and source
  `group/<group-slug>/cycle/<cycle-slug>`. This namespace identifies the curated
  record, not its linked chain action, vendor or group organisation. Existing
  legacy aliases resolve to this same ID before attribution. The registry has
  no seeded off-chain ties and the existing record has no upstream-source field;
  this explicit namespace is the conservative default chosen in the question
  window. Editorial writers must use `proposalEntitySource()` when tying these
  records. No legacy ID, poll ID or upstream match is guessed.
- The network must be exactly mainnet, preview or preprod. Missing/invalid
  configuration yields null and performs no attribution query; never default
  historical mainnet research onto a Preview instance.
- #496 intentionally allows multiple entity ties to one action/proposal. Only
  exactly one tie establishes this singular summary. Zero or multiple ties
  yield null, keeping the underlying record available without choosing a
  recipient over an administrator. A future primary-attribution policy is not
  invented here. Malformed sole-tie details are a 503, not silently missing data.
- Read only `entity_governance_actions` or `entity_proposals` plus public entity
  details. No wallet address/link lookup, no inference through `entity_groups`,
  funding origins, linked actions or proposal vendors. Each lookup is indexed,
  parameterized, one query, and bounded to two rows to detect ambiguity.
- Wallet/claim projections can update the public status of the attributed
  entity; they cannot select another entity or alter its tie. The other
  entity's wallet-link projection cannot change this summary.

The frontend validates and retains the summary without rendering a line; #506
owns that UI. Older proposal payloads without the new key normalize to null for
rolling compatibility. Source-only documents still have no proposal record.

## Requirements and tests

| Requirement | Retained coverage |
| --- | --- |
| R1 Action entity/null, dates, status and logo permission | governance-actions.e2e-spec.ts; entity-attribution.reader.spec.ts; governanceActionCards.test.ts |
| R2 Proposal entity/null and independent explicit tie | proposal-record.sql.spec.ts; proposalDetail.test.ts |
| R3 Wallet-independent entity and tie | governance-actions.e2e-spec.ts changes entity A's link projection while action names B |
| R4 Network/source/alias isolation and nonexclusive ties | proposal-record.sql.spec.ts; governance-actions.e2e-spec.ts; entity-attribution.reader.spec.ts |
| R5 Consumer data retained and validated | governanceActionCards.test.ts; proposalDetail.test.ts |

#516's actual wallet proof/link table and creation API are not merged. The
acceptance test uses the authoritative link fact currently supplied by #496,
`active_wallet_link_count`, and the approved-claim projection, not a fabricated
wallet-link table. No proof verification or live-wallet acceptance is claimed.

## Verification and rollout

Node 26.13.1 and pnpm 12.21.0; disposable local PostgreSQL 17 and Redis only.
Six workers for package tests, two for queue tests and one for the full backend
route suite, whose application bootstraps share migration state. Use separate
empty databases for unit/SQL tests and fully migrated application routes:
existing schema-global index assertions otherwise collide with app indexes.
The activity plan test needs PostgreSQL JIT disabled on its disposable fixture
database to avoid compilation dominating its 180-second ceiling; no assertion,
timeout or production configuration is changed.

Red-first reader/consumer behavior failures were observed. Focused record
PostgreSQL and registered HTTP checks, all-package type/lint/build checks and
full unit suites were run. Final checks: backend 1,606 tests and 124 registered-route cases; frontend
3,978 tests (also rechecked as two final shards of 2,068 and 1,910); queue
421 tests, plus real PostgreSQL quota/BullMQ checks. All package type checks,
lint and production builds pass; baseline lint warnings remain. Commands and
environment details are in the MR Verification.
Two optional ClickHouse integration cases remain environment-gated; no
ClickHouse service or columnar query changed in this MR.

GitNexus impact calls cannot resolve these newer record/consumer symbols; its
shared server cannot inspect this isolated clone for change detection. Caller
search and manual full-diff review supplement this explicit limitation. OCR
is used only to select files and rules, never to invoke an external reviewer.

No new migration, secret, public endpoint, queue change, claim/link writer or
UI rendering. Deploy only through human-run `app-preview`, then `production`
with the ordinary release promotion. Verify same-network configuration and a
known single tie, a null case and a multi-tie case. Rollback reverts application
code; existing registry rows are unchanged. `weblate_screenshots` is unrelated.
Remote CI is not checked, triggered manually or watched. No merge/deployment.

Final inline adversarial review covered all 18 changed files under OCR 1.13.13
rules. One environment-dependent unit fixture was corrected: an undefined
ConfigService key could fall back to the runner environment; an explicit empty
network now makes the no-network fixture deterministic. The red failure under
CARDANO_NETWORK=mainnet and subsequent passing checks are retained as evidence
in the delivery report. No remaining code findings.
