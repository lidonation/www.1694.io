# Dingo/Adder provider coverage (#559)

[Work item](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/559).
Target `release/2.0.0`, confirmed by Darlington. Isolated verification only:
no provider replacement, application imports, database writes or transaction sends.

## Requirements and slices

| ID | Contract | Slice |
| --- | --- | --- |
| R1 | Inventory every queue provider request and backend consumers, including pagination and errors. | Inventory |
| R2 | Test exact client paths and unchanged sanitized response shapes, decimal precision, pagination and deferrals. | Offline contracts |
| R3 | Compare complete DRep totals and sampled delegator amounts at an identical Preview chain point/epoch, including both sides of an epoch boundary. Missing data is unknown, not zero. | Parity |
| R4 | Verify lifecycle and metadata against known Preview actions; record every consumed field's coverage, pinned versions and evidence. | Evidence |
| R5 | Define metric chain point, epoch, live/snapshot distinction, freshness and provenance across storage candidates. | Inventory/parity |
| R6 | Draft authoritative query/epoch/history questions for Blink Labs; retain current sources for all gaps. | Runbook |
| R7 | Submission validation must be mocked only, never send a real transaction solely to test it. | Offline contracts |

## Locked data contract

`queue-backend/src/experiments/dingo-coverage/contract.ts` defines the stake
observation envelope and parity result; per-field verified/unsupported/unverified
status lives in the runbook ledger. Amounts are canonical non-negative decimal
strings; null means unavailable. `capturedAt` and the comparison clock are ISO 8601
instants with `Z` or an explicit offset; zone-less times are rejected. Comparison requires Preview, explicit version/evidence/source, the same
block hash AND slot AND epoch AND semantics, identical complete membership,
a distinct independent source and captures within a caller-supplied freshness
budget. No production freshness budget is invented. A sample is complete only for
its named sample, not the global population. The caller must attest that membership
is independently established; equality of two partial lists does not prove a total.

Passing the offline comparator proves equality of supplied observations, NOT source
truth, historical availability, endpoint coverage, or production readiness. It cannot
authenticate evidence or establish source independence beyond distinct source labels;
a human must establish that provenance. Lifecycle/metadata require separate field checks.

## Guidance and provenance

Sources: the work item and related #556–560, root AGENTS/CLAUDE,
README/CONTRIBUTING, backend/queue READMEs, CI, provider clients/tests,
stake/proposal workers/entities, `docs/cardano-api.md`, specs 03,
`drep-epoch-stake.md`, and `557-adder-delivery-recovery.md`. The `.claude/docs`
constitution and spec template named in `CLAUDE.md` are not tracked in this
repository, so this spec supplies the contract. New code is additive and isolated;
existing symbols are not modified.

#556's last handoff has no accepted deployment or API endpoint. Its candidate
pins are Dingo 0.94.2 (ea9a4b2) and Adder 0.47.0 (3e43658).
Dingo's pinned README and Adder's pinned governance schema are source evidence only.
See the [runbook](../implementation/559-dingo-api-coverage.md) for field evidence,
metric definitions, execution and deferred live acceptance. Keep the MR Draft
until live requirements R3/R4 and authoritative semantics are satisfied.
