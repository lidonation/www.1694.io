# DRep Timeline: gateway chain tip

Target: `release/2.0.0`. First Timeline migration slice; no UI, schema, reader permissions, indexer or event-source changes.

- **R1 — One observed epoch.** On Preview with `GOVERNANCE_TIP_GATEWAY=true`, reuse the existing validated and shared `/api/v2/governance/tip` read to bound Timeline epochs, validate cursors, set `chainEpoch`, check coverage and load public figures. Use the envelope's `epoch`, not a stake snapshot epoch. The figures cache uses the verified Preview network. Do not fetch a second compatibility tip for the same response or use a vote-only sync marker to claim Timeline coverage.
- **R2 — Preserve fallback contracts.** A failed or wrong-network native tip returns `503` before the Timeline query, with no provider fallback or wall-clock estimate in the enabled path. When disabled or on a non-Preview network, the existing list and figures behavior is unchanged. Public and session-scoped data stay on their existing readers.

## Gateway follow-up

The native Timeline route supplies DRep registrations, updates, retirements and vote certificates. It does not yet replace the app's whole-epoch list contract: it pages forward by a chain cursor and lacks by-epoch counts, bounded epoch ranges in both directions, DRep-level delegation transitions (including automatic options), and receipt-equivalent coverage for the selected data. Vote and stake figures must still follow the [Timeline API contract](../implementation/321-timeline-api.md). To migrate the event rows, agree a snapshot-pinned, epoch-bounded ledger read and coverage with the gateway team. App claims, notes and visibility stay local regardless of the ledger source.

## Verification

Test that the list and figures share one authenticated Preview tip, use the indexed epoch for cursor and coverage decisions, and return `503` without attempting a legacy read when the configured native source fails. Test flag-off Preview and non-Preview behavior. The existing epoch pagination, account visibility and figures suites remain applicable. No new flag or deployment required; use the existing [Preview governance tip rollout](../cardano-api.md#preview-governance-tip).
