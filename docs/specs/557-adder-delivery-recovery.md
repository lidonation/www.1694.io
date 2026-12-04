# Adder event delivery, replay and rollback recovery (#557)

Source: [work item #557](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/557)
(Dingo + Adder test 2). Target `release/2.0.0`. Preview only; nothing here is wired into the
running queue, API or chart, and no application table is read or written.

## Verdict

Adder's built-in `postgres` and `clickhouse` outputs **cannot** be the ingestion boundary.
Both drop events and keep running, and Adder's ChainSync cursor moves past events before any
output has persisted them. On Preview the `postgres` output also rejects every transaction that
carries a CIP-68 asset name, on every replay. A durable path does recover correctly:

**Cardano node → Adder (durable `webhook` output) → text inbox → shadow PostgreSQL (atomic
checkpoint) → rebuildable analytical projection (own checkpoint)**, with Adder always restarted
at the shadow's committed intersect points, never at its own cursor.

It is slow (about 20 events/s), so on mainnet it is viable near the tip only with Adder sending
block, rollback and governance events, plus periodic independent reconciliation (see Limits).

## Requirements

| ID | Requirement |
| --- | --- |
| R1 | Pin the Adder release; establish when its cursor advances relative to output persistence. |
| R2 | Exercise failures before/after writes and checkpoints on Preview (PostgreSQL down, Adder killed with writes in flight); verify recovery against an independently recorded block range. |
| R3 | Choose and document the authoritative replay source and the node replay/reconciliation method. |
| R4 | Deterministic queue-backend tests: duplicate delivery, rollback then reapplication, checkpoint transaction failure. |
| R5 | Shadow consumer commits its projection checkpoint with its updates in its own transactional store; never modifies live tables; no cross-database atomicity assumed. |
| R6 | Replaying from an older checkpoint converges to the same shadow state; unrecoverable gaps are recorded. |
| R7 | Analytical projection is a separate failure boundary: unavailable or rebuilt store catches up, including after PostgreSQL commits but before it does; rollback corrections propagate; reconcile at the same chain point. |
| R8 | Assess Adder's ClickHouse output in the chosen release. |
| R9 | Where the built-in output cannot meet recovery, document the gap and evaluate an alternative. |
| R10 | Duplicates, rollback then reapplication, deletion/correction propagation and no double counts in each storage design. |
| R11 | Safe restarts of every component; a single writer per projection. |

## Pinned versions and provenance

- Adder **v0.47.0** (`adder-v0.47.0-linux-amd64.tar.gz`, tag commit `3e43658c`). The ticket links
  docs at `1ef547ca`; it differs from v0.47.0 only in node-connection close timeouts, and the
  `postgres`, `clickhouse` and `webhook` outputs and their docs are identical.
- Source: public Preview relay `preview-node.play.dev.cardano.org:3001` (network magic 2), node-to-node.
  #556's in-cluster Preview stream did not exist yet, so these runs used the public relay. A
  human must repeat them on that stream (see Rollout).
- Stores: three disposable local PostgreSQL 17.12 clusters (Adder output/inbox, shadow, analytics)
  and ClickHouse 26.12.1 (local server). Independent source: Koios Preview `api/v1`.
- Read: the ticket and #556/#558; AGENTS/CLAUDE/README/CONTRIBUTING; `queue-backend` README,
  `sync-run.ts`, its spec and `sync-state.entity.ts`; Adder `docs/postgres.md`, `clickhouse.md`,
  `webhook-durability.md`, `governance.md`, and `input/chainsync/{chainsync,cursor_state}.go`,
  `output/{postgres,webhook}`, `cmd/adder/main.go`. The `.claude/docs` constitution/specs and
  `.spec` that CLAUDE.md names do not exist in this checkout; this file records the contract.

## Findings (R1, R2, R8, R9)

1. **The cursor advances on emit, not on persistence.** `setPendingCursor` runs once a block's
   events enter the output channel; `persistCursorLoop` flushes it every 5 s and again on stop.
   Nothing ties it to an output acknowledgement.
2. **The `postgres` output drops failed inserts and keeps running.** The pipeline error channel
   is only logged (`cmd/adder/main.go`). Live run: catch-up from block 4917790 with Adder's own
   cursor (`--input-chainsync-state-path`), PostgreSQL stopped (`immediate`) for 17 s. **5,143**
   events failed to connect and 1 hit EOF. Only 4,978 of 7,836 blocks persisted, yet Adder's
   cursor was saved at slot 129706912 (the tip). Restarting from its own cursor can never refill
   the 2,858 missing blocks.
3. **`jsonb` rejects CIP-68 asset names.** Adder decodes asset names into JSON text; CIP-68 labels
   start with zero bytes (`0014df10…`) and become `\u0000`, which `jsonb` rejects (SQLSTATE 22P05).
   **599** events were dropped this way in the same catch-up, starting with transaction
   `9ca66f16…` in block 4917828. Replaying from the shadow checkpoint lost it again (76 more
   errors in 12 s), so the shadow halted at the same block every time. This loss is deterministic.
4. **The `clickhouse` output is not a recoverable log.** ClickHouse paused (`SIGSTOP`) for 15 s:
   one batch was reported as failed (`context deadline exceeded`), yet it was committed when the
   server resumed. All 7,866 blocks and 7,172 transactions matched Koios. The error log is
   ambiguous. ClickHouse killed and restarted after 10 s: 38 batches failed, Adder kept running,
   and **1,811 of 7,847** blocks were lost. There is no durable queue, and the table order is
   analytical, not a replay order.
5. **Adder transaction events omit votes and proposals**, so a lone lost `input.governance` row
   is invisible to any consumer of the stream (pinned by a test). Only a fail-stop transport or an
   independent reconciliation catches it.
6. **Durable `webhook` output fails-stop.** With the receiver stopped, Adder made 4 attempts
   (1 s, 2 s, 4 s back-off), reported a terminal failure and exited with code 1, keeping 11 entries
   in its SQLite queue. On restart it replayed them in order before the new session. After a
   `SIGKILL` mid-catch-up, 1 entry was pending and the shadow stayed consistent. Deliveries carry a
   stable `X-Adder-Delivery-ID`, so replays are at-least-once and deduplicated by the inbox.

## Design (R3, R5, R7, R11)

- **Authoritative replay source: the Cardano node, via ChainSync from the shadow's own committed
  points.** Adder's cursor, `adder_events`, the inbox and ClickHouse are disposable staging.
  `adder-shadow intersect` prints up to 16 committed points (newest first, exponentially spaced,
  then the start block) for `--input-chainsync-intersect-point`. The node picks the newest one
  still on its chain, so recovery also works when the checkpoint itself was forked away. Restarting
  there makes Adder emit a rollback to that point first (observed live), which reverts any partial
  work after it.
- **Failure boundaries:**

| Boundary | Commits | On failure |
| --- | --- | --- |
| Adder process and its queue | durable webhook SQLite entry | stops; pending entries replay on restart |
| Inbox (text, `delivery_id` unique) | one row per delivery before 2xx | 503 → Adder retries; 4xx → Adder stops |
| Shadow PostgreSQL | block, governance rows, journal entry, chain checkpoint and source position in **one transaction** | previous checkpoint intact; gaps, forks without rollback, incomplete blocks and malformed rows halt with a reason until a rollback to a committed point arrives |
| Analytical projection | facts + its own journal checkpoint (atomic in PostgreSQL; idempotent replay for non-transactional stores) | catches up from the shadow journal, or rebuilds from a snapshot taken at one journal position (also automatically when its checkpoint is ahead of a re-initialised shadow journal); one advisory-locked writer, and a batch read before the checkpoint moved is refused |

- **Block assembly.** A block commits only when the next block or rollback arrives, with every
  transaction index `0..n-1` present and each governance event after its transaction event.
  Duplicate blocks (same hash and slot) are ignored. A block must extend the checkpoint by exactly
  one block number. Rollbacks delete everything after the target and journal one `revert` per
  removed block.
- **Isolation.** All tables live in a validated schema (`adder_shadow`, `adder_analytics`;
  `public` and system schemas are refused). The CLI refuses any network but Preview, and one
  transaction-scoped advisory lock admits a single writer per shadow (and per PostgreSQL
  analytical projection). The existing
  `cardano_sync_run`/`staged` batch machinery was reused as a pattern (durable position plus
  idempotent re-entry inside one transaction), not as code: its job-run semantics do not model
  chain rollbacks.

## Evidence (R2, R6, R7, R10)

Durable webhook path, start block 4917790 (`129516565.b6adbe45…`), shadow schema `adder_shadow_w`:

- Receiver outage and Adder `SIGKILL` (above), then a full catch-up from block 4918058 to 4925686:
  13,712 events in 666 s (≈21 events/s with transactions). Sending only block, rollback and
  governance events: 797 events in 40 s (≈20 events/s, ≈20 blocks/s). The per-delivery cost
  dominates; where it goes (SQLite, HTTP or inbox commit) was not isolated.
- **Independent check** (`adder-shadow verify 4917791 4925686`): all **7,896** block hashes match
  Koios; vote transactions 6/6 and proposal transactions 1/1 match.
- **Older checkpoint**: Adder restarted at block 4923461 → **2,225** reverts and reapplication. The
  digest of blocks and governance rows up to 4925686 was identical before and after (`373fe166…`).
- **Analytics outage**: analytical PostgreSQL killed (`immediate`) while 300 blocks were reverted and
  reapplied. After restart its checkpoint was intact at journal 12368; it caught up 600 changes and
  reconciled `match` at 12968. A rebuild into an empty schema also matched.
- Two ordering bugs were found only by these live runs and are fixed with regression tests. The
  inbox reader and the journal reader were sorting by the text alias of a bigint (`ORDER BY
  position`/`seq`), which skipped journal reverts once sequence numbers passed 9,999.

Deterministic tests (`queue-backend/src/adder-shadow`, Vitest; SQL specs use
`METRICS_TEST_DATABASE_URL` or CI's `QUOTA_TEST_DB_URL`):

- `adder-events.spec.ts`: recorded Preview rows, exact lovelace beyond 2^53, rejected network/hash/origin.
- `block-assembler.spec.ts`: completion at the next boundary, lost block/transaction rows, repeated
  rows, and the lone lost governance row that cannot be detected.
- `shadow-store.sql.spec.ts`: duplicate delivery, rollback then reapplication, checkpoint
  transaction failure (trigger), halt and resync, older-checkpoint convergence, unrecoverable
  rollback, single writer (shadow and analytics, including a stale analytics batch), analytical
  crash before checkpoint, analytics ahead of a re-initialised journal, numeric journal order, and 12 seeded
  runs mixing duplicates, forks, lost rows, Adder restarts at random older points, consumer
  restarts (random batch sizes) and analytical outages. Each run converges to the canonical chain
  for the shadow, a transactional and a non-transactional analytical store, and a rebuild.
- `webhook-inbox.sql.spec.ts`: NUL escapes survive, a replayed delivery is stored once, ordered
  reads past nine rows, and unrecoverable requests are rejected so Adder stops.
- `independent-check.spec.ts`: block-range and transaction-set comparison; an empty or partial
  independent range fails.

## Unrecoverable gaps and limits (R6, R9)

- A rollback deeper than the shadow's start block halts as unrecoverable. The only remedy is a new
  shadow started at an older block (rebuild), as recorded by the test.
- With the `postgres` output: lone governance-row losses are undetectable (finding 5), and CIP-68
  transactions are lost on every replay (finding 3). Do not use it.
- With the durable webhook: a crash can lose events upstream of Adder's SQLite append. That is safe
  only because restarts use the shadow intersect, never `--input-chainsync-state-path`.
- At ≈20 events/s, catching up the full mainnet Conway history with transaction events is
  infeasible. Sending only block, rollback and governance events removes the transaction-index
  completeness check, so pair that mode (`run --governance-only`) with a scheduled `verify`
  against an independent source. `verify` fails unless every height in its range was compared
  on both sides, so an empty or lagging Koios response never reads as a pass.
- Preview figures are not mainnet capacity; no mainnet run was made.

## Operating it (Preview)

```sh
cd queue-backend
export ADDER_EVENTS_URL=… SHADOW_DATABASE_URL=… ANALYTICS_DATABASE_URL=…   # isolated databases
pnpm exec ts-node scripts/adder-shadow.ts init <slot>.<hash>.<blockNumber>
pnpm exec ts-node scripts/adder-shadow.ts receive 3157 &        # durable webhook inbox
adder --input-chainsync-network preview --input-chainsync-address <preview node host:port> \
  --input-chainsync-intersect-tip=false \
  --input-chainsync-intersect-point "$(pnpm exec ts-node scripts/adder-shadow.ts intersect)" \
  --output webhook --output-webhook-url http://127.0.0.1:3157/ \
  --output-webhook-state-path /var/lib/adder/webhook.sqlite
pnpm exec ts-node scripts/adder-shadow.ts run --follow          # exit 3 = halted: restart Adder as above
                                                                # add --governance-only when Adder sends no transaction events
pnpm exec ts-node scripts/adder-shadow.ts analytics catch-up    # or rebuild | reconcile (one writer per projection)
pnpm exec ts-node scripts/adder-shadow.ts verify <fromHeight> <toHeight>   # exit 4 = mismatch or incomplete comparison
```

## Rollout (manual, after #556)

1. Repeat the receiver outage, Adder `SIGKILL`, older-checkpoint replay and analytical outage
   against #556's in-cluster Preview stream, with each store in its own pod, and record `verify`
   output for the recorded range. Tear down afterwards.
2. #558 and #560 should consume this boundary (inbox → shadow → analytics) rather than Adder's
   PostgreSQL or ClickHouse tables.
