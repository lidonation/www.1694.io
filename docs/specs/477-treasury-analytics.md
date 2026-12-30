# Treasury analytics API (#477)

## Contract

`GET /analytics/treasury?from=N&to=N` is public and read-only. Query epochs
are nonnegative int4 integers. Either endpoint may be absent; `to` defaults to
the current chain epoch, `from` to `max(0,to-72)`. Clamp future `to` before
checking order. Reversed periods return 400 with a readable reason. Unknown
keys are stripped; malformed/repeated values return the shared validation body.

Every amount is a decimal lovelace string. A source failure gives `unavailable`,
its source name, a bounded reason and null data, never a synthetic zero.
Partial local history has only held epochs, its actual `onRecordFrom`, a latest
epoch/read timestamp and completeness reasons. The request period stays visible;
series stop at their own last available epoch. Complete describes coverage through the requested epoch, not just a successful
SQL read. `source.readAtKind` distinguishes successful sync and curated read.
Proposals use the existing `cardano_sync_completion` receipt for
`proposals-sync:all`, not row timestamps or facts-backfill runs. Missing receipts
mean unavailable, and a behind receipt marks partial and stops series at that
epoch. The db-sync record also has an atomic sync receipt.

History is network-scoped. The local proposal/funding tables are already scoped
to the deployment's network. No configured mainnet limit is applied on Preview.
The chain epoch is read via the existing gateway; on failure the stored treasury
checkpoint is the conservative horizon (`horizonSource=treasury_history`). If
neither is available the API returns 503, not an invented epoch. The chain epoch uses the shared
60-second cached read, and the history read is bounded to the resolved period
(including the default 73-epoch window), never the whole record. Each source
failure is logged server-side; the response carries only the bounded reason.

Pots are usable even when income reconciliation failed. Income and donation
parts surface incomplete epochs and never convert null income to zero. Out
retains paid, unpaid and pre-Conway legacy treasury rewards separately; enacted
counts/amounts come from proposals and are not assumed to be payments.

Withdrawal totals describe all submitted actions through the selected last
epoch, classified by lifecycle as of that epoch. `requested` is the overall
amount, with enacted, inVoting, expired and other (ratified pending/dropped)
subsets. An action expires after its last eligible expiration epoch. Period
series use enactment epoch, with a running total from the first governance
action, not from `from`. Missing normalized withdrawal facts make this part
unavailable rather than a lower total. All recipient rows are summed exactly.

The curated mainnet limit and provenance are copied from Analytics spec §5:
500,000,000 ada, epochs 613–713 inclusive. Withdrawn against it means enacted
within that interval through `min(to,713)`, independent of `from`.

Group matching uses `tx_hash#cert_index`, not the CIP-129 proposal id. Repeated
cycles for the same group count once. An action with contradictory cross-group
links is retained in `noGroupLinked` with a partial warning; it is never counted
twice. Groups plus unlinked always equal enacted in the selected period.

`distribution` (#877) is what the treasury contracts did with the enacted money.
`flows` is read from our own tables. `coverage` also needs the enacted
withdrawals, which come from the gateway, so it can be unavailable while `flows`
is not. The rules for both are in
[on-chain treasury tracking](864-treasury-tracking.md#treasury-analytics).

## Requirements and slices

- R1: validated independent analytics route, epoch defaults and clamp.
- R2: pots, derived income, donation totals and transaction/address evidence.
- R3: paid/unpaid Out, exact enacted series/running total and lifecycle totals.
- R4: sourced mainnet limit, fixed-window sum and Preview isolation.
- R5: sourced group sums plus unlinked reconciliation without duplication.
- R6: independent source failures, coverage starts, completeness and freshness.

Tests: isolated PostgreSQL migrations/fixtures plus controller HTTP tests, each
linked to these requirements in the MR. No frontend or indexer changes.

## Guidance consulted

Ticket #477 and its discussion, linked #476/#369/#490/#272, pinned Analytics
spec `21468378` and the current spec, AGENTS.md, CLAUDE.md, CONTRIBUTING.md,
README.md, backend README, treasury history implementation notes, request
validation and Governance Outlook patterns. No `.claude` constitution/specs,
`.spec`, adjacent project guidance or external plan exists in this fresh clone.
Current project specs under `docs/specs` and the ticket govern this work.

## Verification and rollout

No migration or new runtime setting is introduced. Deploy the API before the
Treasury UI. The #476 migrations and its verified db-sync backfill are prerequisites
for complete history. Without that source, withdrawal parts still work when the
chain epoch is available. The limit is curated and mainnet-only.

The local test fixture uses the #476 treasury migration on an isolated PostgreSQL
17 database, with real SQL and HTTP, exact values above Number precision,
multiple withdrawal recipients, failures of each source, gaps, lifecycle
boundaries, both networks, group conflicts and limit boundaries. Normal tests
use six workers; application acceptance uses one worker to avoid shared-app
fixture interference. No UI, screenshot or accessibility change is claimed.

The release baseline omitted two existing Cypress specs from shard timings:
`Locales/notesMessages.cy.ts` and `Proposals/routes.cy.ts`. Their entries use the
existing scheduler's median weight provisionally, not a measured runtime. This
repairs the inventory guard without changing CI or quarantining any test.

The remote GitNexus connector cannot read this isolated checkout for diff
analysis. AppModule impact was LOW (one direct importer, no indexed process);
local diff review and OCR file rules cover the actual changed files. No native
issue-branch relationship is inferred from the branch name.
