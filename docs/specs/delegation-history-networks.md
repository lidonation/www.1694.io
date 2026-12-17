# Delegation history on Preview and Mainnet

Started: 2026-12-13T20:12:24Z. Requested: fully populate delegation analytics on
both networks, without substituting voting power for staked ADA.

## Requirements

- R1: the existing stake-history reader supports independently enabled Preview
  and Mainnet, retaining the legacy Preview switch for backwards compatibility.
- R2: the gateway and bounded projector enforce the selected network and its
  settlement depth (432 Preview, 2160 Mainnet); missing/rolled-back observations
  remain gaps. No network is enabled by this code change.
- R3: distinct delegating-address history is shared by DRep and Delegation
  analytics, independent from DRep turnout/distribution requests. It counts
  only addresses delegating to a DRep: automatic options are excluded and
  voting-only addresses included. The gateway's broader count (automatic
  options included) stays available to other consumers and is never published.
  An opening without the DRep-only figure is missing, never zero.
- R4: size bands require reconciled per-address delegated voting-power snapshots,
  not epoch_stake. Historical snapshots cannot be fabricated from certificates.
- R5: movements require complete ordered delegation/deregistration history,
  distinct-address period totals and independently known historical amounts.
- R6: publish only verified observations; preserve missing data and independently
  validate Preview and Mainnet coverage, rollback, request budgets and load.

## Sources and decisions

Read root AGENTS/CLAUDE, CONTRIBUTING, backend README, specs 487 and 625,
remove-chain-sync, infrastructure AGENTS/README and the delegation analytics
reference and Preview pilot runbook. The ignored .claude constitution and .spec
are absent in this checkout. App target is dev; infrastructure target is main.
No app-owned chain sync or historical scans on API requests. Each repository
needs its own reviewable change because the gateway and app are separate repos.
The DRep turnout work in another branch is coordinated, not duplicated.

## Release gates

Both deployed app stake switches were false on 2026-12-13. A switch is not proof
that a projection exists: do not activate it until its per-network projection
and serving path pass parity and load tests. Mainnet is a separate rollout.
R4/R5 require verified amount inputs; neither aggregate DRep power nor vote
certificates can recover historical per-address amounts. Keep those amounts
unavailable until such an input has been established. Source availability and
actual deployments are separate from implementation tests.

## Implemented reader contracts

The existing `delegation-stake` gateway response is unchanged. The shared
`DELEGATION_STAKE_ENABLED` switch supports both networks, with explicit false
winning over the legacy Preview-only switch. The old switch cannot enable
Mainnet. Helm and the Preview/production jobs pass independent environment values.

`delegation-count?from=N&to=M` returns a native verified-tip envelope whose data
is an array of `{epoch, addresses, dreps, observed_at, boundary_hash}`.
`addresses` counts distinct addresses whose last valid pre-opening certificate
delegates to an ordinary or automatic target, including voting-only addresses,
excluding deregistrations; `dreps` is the ordinary-DRep subset, or null for an
opening the gateway has not projected it for
([infra !648](https://gitlab.2lovelaces.io/2lovelaces/infrastructure/-/merge_requests/648)).
The provider owns certificate completeness, independent count reconciliation and
rollback-aware projection. Each window is at most 100 epochs. The app maps
`dreps` to `count`, omits rows without it, validates safe integers, unique
in-window closed epochs and current provenance, and shares the cached reader
between DRep and Delegation.
No per-DRep or tally fanout is needed to read the Delegation page.

`DELEGATION_COUNT_ENABLED` / Helm `analytics.delegationCountEnabled` is false by
default on both networks. Persist each switch as an environment-scoped CI variable
only after the matching gateway projection has passed its rollout checks. Run
`app-preview` for Preview; promotion to main and the `production` job are required
for Mainnet. This change triggers neither deployment nor projection publication.

Size-band history and movement amounts remain unavailable, not approximated.
A complete fix still requires independently verified historical amount inputs,
their projection/reader implementations, ongoing projection publication, and
per-network data/load validation. Do not mark the overall page populated based
on the passing stake/count fixtures alone.
