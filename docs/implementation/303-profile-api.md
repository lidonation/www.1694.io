# #303 profile API implementation

Started at 2026-11-28T05:53:34Z. Target: release/2.0.0.

## Sources and decisions

Read ticket #303 and all 30 system notes, linked issue bodies/notes (#240,
#290, #305, #308, #309, #318, #319, #322, #331, #333, #391), current
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, package READMEs, release stack decisions,
profile spec 06 sections 15–16 and activity spec 07. The referenced
.claude/docs/project-constitution.md and .claude/docs/specs do not exist.
The merged docs/specs are the applicable specification. No adjacent project
instructions were present in this isolated clone. No production data used.

Scope: API plus compatibility consumers, not the redesigned profile/voter pages.
Participation uses lifecycle epochs, never local insertion dates or active_epoch.
A missing registration event means unavailable, not epoch zero. All registration
periods are one record; closed actions during a retirement gap are excluded.
The latest on-chain/local snapshot is authoritative for current delegation;
history is never evidence of current state. Source unavailable distinguishes an
unknown delegation from a known never-delegated address.

## Requirements

- R1: closed-action participation since registration; one action once across aliases.
- R2: numerator/denominator/rate/non-votes share one window; unknown, empty and
  automatic have null figures and reasons; lookup failure is HTTP error.
- R3: explicit current delegation kind, target and provenance; at most one current
  history row, including repeated delegations and automatic targets.
- R4: unknown balance null; known zero retained; typed requests and consumers updated.
- R5: profile share totals and exact previous-epoch voting power; preserve zero,
  omit unknown previous live stake/delegators rather than invent history.
- R6: enacted treasury sums/counts attributed at ratification; unavailable until
  historical vote completeness can be proven (#322).
- R7: authoritative current chain epoch accompanies delegators, including empty lists.

## Data limitations

Proposal votes have a unique (proposal_id,voter) key and overwrite changed votes.
There is no complete vote-at-ratification source or completeness marker. Therefore
R6 numeric totals are blocked; treasury returns null with a reason. No latest-vote
substitution is safe. drep_epoch_stake stores only voting power, not historical
live stake or delegator count; those R5 values are omitted. Existing stake snapshots
are indexed observations, not reconstructed live balances at a past boundary.
No indexer expansion or remote infrastructure changes are part of this MR.

## Contract

backend/src/common/profile-api.types.ts and frontend/types/profile-api.ts define
matching response additions. Participation keeps count names but makes unavailable
figures null and adds rate/reason/window. Profile adds profile_metrics. Current
delegation is explicit; drep_id remains the compatibility target identifier.
Currency units: profile power in ADA, treasury sums (when available) integer lovelace.
The directory's separate six-epoch turnout is unchanged.
