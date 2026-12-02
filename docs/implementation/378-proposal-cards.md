# Proposal cards (#378)

Started 2026-12-02T20:59:35Z. Target release/2.0.0. Spec09 sections
6.2a, 6.3, 8.3, 13 and 18 and ticket #378 govern this implementation.
Root AGENTS/CLAUDE, frontend README, stack spec07, implementation notes
323/370/375 and installed UI SDK guidance were consulted. CLAUDE's referenced
`.claude/docs/project-constitution.md` and `.claude/docs/specs` do not exist.
The tracked spec09 is the current applicable specification. No adjacent
project-specific overrides were found in this isolated checkout.

## Locked presentation contract

The list supplies `cardContext` with mechanism and cycle state from the selected
registry record, not from a guessed group slug. The row supplies its status words,
figures and optional per-award source figures, distribution date and recipient name.
Missing imported dates/names remain missing; historical data is not backfilled.
`CardPoll` takes both shares from the existing authoritative tally API; never derive
a No share from Yes or reweight the participants in the browser. Own-response text
is available only for an authenticated DRep with a successfully refreshed tally.
The response state is not stored separately from that tally.

## Requirements and slices

- R1: row-defined status Badge and proposer title h3, two lines; vendor only if known.
- R2: distinct on/off-chain icons and words; exactly one preference-aware action link.
- R3: requested amount, paid/awarded progress, explicit missing stub and unratified wording.
- R4: DRep-mechanism-only poll; API shares, responses/open/own response; closed pending hides shares.
- R5: whole-card native navigation with independent links and no nested anchors.
- R6: award address/name/date/transaction and conditional per-source figures/list explanation.
- R7: AlphaGrowth is one programme panel with unpublished stub and programme record link.
- R8: English messages, shared components/tokens, accessible names, reflow and themes.

Slices: contract; API context and card forms; poll connection and list integration;
retained regression/browser coverage; full review/verification and delivery.

## Decisions and limitations

The live list uses CycleProposalCard, not the unused legacy ProposalCard. The legacy
component and numeric off-chain detail page remain in their separate redesign work.
Card destinations retain row IDs and group/cycle query context; the record-detail UI
is separate work. Governance action availability remains governed by the existing
shared feature flag, not switched on here. No funding data or poll snapshot is invented.
The index does not contain the new cycle components; remote GitNexus is not this
checkout. Direct import/caller and git-diff review supplement it, not a graph pass.

Contract refinement: `poll.proposalId` is an optional, explicitly imported numeric
provider identity. A chain ID is never guessed to be a GovTool proposal ID. Existing
rows without a poll do not make a per-card tally request. Closed imported polls
without a provider identity show pending shares with the held response count.
A tally read failure is unavailable, not proof that the final snapshot is pending.
CardPoll therefore has an explicit unavailable state. This uses the existing tally
API; no direct GovTool read or credential is introduced in a card.
