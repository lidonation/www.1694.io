# Governance action view activation (#424)

Target: `release/2.0.0`. Started 2026-12-03T13:20:48Z.

## Requirements and locked contracts

- R1: Enable the shared internal-page availability signal. Ordered multi-link,
  single-link and own-page selections remain owned by governanceActionLinks.
- R2: The action head renders only the selected external view, as a secondary
  button before Copy link. Voting and transaction destinations remain independent.
- R3: Internal action links read “View the action”, stay in-tab and append the
  action title to their accessible name; missing source titles use Title unavailable.
- R4: Preferences show the existing exact choice-specific available sentence.
- R5: Reference cards, their tally rows, mandate cards and proposal on-chain lines
  reuse the shared builder; all external destinations follow the configured network.
- R6: Anonymous destinations return direct 200 with public content and canonical
  metadata; initial crawler links use deterministic server defaults. Preserve
  noindex for action pages; this does not authorize an indexability rollout.

Reuse Handoff and GovernanceOptions unchanged. GovernanceLinks accepts an optional
source title for accessible naming. The action head consumes the same builder with
currentActionId, so it cannot offer a self-link. New head copy uses the existing
English feature-message adapter; translation is #425. Preserve AdaStat URL syntax.

## Sources and decisions

Read #424 and all notes, related #324/#325/#419/#425, design #361 and route #416;
current AGENTS, CLAUDE, README, CONTRIBUTING, frontend SDK instructions, specs 07
and 14, preferences implementation and public SEO gate, affected tests and CI.
The historical .claude/docs constitution/spec and .spec are absent. Current
tracked specs govern. No parent/epic or attachment is supplied by #424.
GitNexus cannot find the newer affected frontend symbols: direct caller inspection
is required, not a clean graph claim. ReferenceLinks serves full/compact cards
and mandate cards; tally rows have no independent action destination. Legacy
GovernanceLinks and proposal OnChainLine are the other builder consumers.
The proposal action summary has no source action title; do not pretend its
proposal title is the action title. Use the existing unavailable-title wording.
No new storage, dependencies, widgets, backend or indexability changes.
