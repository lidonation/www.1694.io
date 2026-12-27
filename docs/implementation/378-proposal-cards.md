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
registry record, not from a guessed group slug. The programme panel and its record
link follow the `operating-group` mechanism; no component compares group slugs. The row supplies its status words,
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
- R7: an `operating-group` mechanism (today only AlphaGrowth) without
  records is one programme panel, named from the group, with unpublished stub and
  programme record link. With records it lists them as cards.
- R8: English messages, shared components/tokens, accessible names, reflow and themes.

Slices: contract; API context and card forms; poll connection and list integration;
retained regression/browser coverage; full review/verification and delivery.

## Decisions and limitations

The live list uses CycleProposalCard, not the unused legacy ProposalCard. The legacy
component and numeric off-chain detail page remain in their separate redesign work.
Card destinations retain row IDs and group/cycle query context. A minimal read-only
source record view exposes title, group, cycle and three funding facts; the full
record-detail redesign remains separate work. Governance action availability remains governed by the existing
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

## Navigation integration

`GET /actions-proposals/records/:id` reads only the existing curated record service,
returns 404 for absent records and never contacts the discussion provider. This
keeps award and chain identifiers out of the numeric provider API. Numeric legacy
requests and their concurrent document/record reads are unchanged. The frontend
selects this explicit source-only read for nonnumeric route IDs. New source views
validate their public fields, display no poll/write affordance, and retain group
and cycle in the back link. This is a narrow card-navigation integration, not the
full #384 identity/distribution/timeline design.

## Verification scope

Penpot read timed out; no fresh pixel-level parity sign-off is claimed. Written
spec and local Chromium fixture checks cover card reflow, independent native
links, contrast and source-record navigation, not live wallets or native assistive
technology. Missing DAO recipient names/dates and absent poll imports are not
invented. Non-English card translations remain #389; the supplemental English
catalog follows the existing budget figures pattern.

## Target integration and browser runner

The target advanced to a3e00bd2 (#376) before the first push. The card contract
now extends `lib/cycleProposalList.ts`, retaining source reports, distribution
identity/date and poll mappings through the validated server seed. The new list
frame, URL scope helpers, SSR seed, group card and DOM slots are preserved.

The dev-only browser runner accepts optional comma-separated
`DEV_BROWSER_WARM_PATHS`. It compiles those local paths before Cypress connects,
preventing cold detail compilation and Next HMR startup from being mistaken for
navigation failure. The default runner behavior is unchanged. The retained
browser assertions and retry count were not weakened. An initial cold-run request
wait and one Next HMR-before-router-init failure were investigated; the fully
prewarmed run exits 0 with all eight tests passing. One combined build/browser
shell also reached its outer time limit after printing 8/8; the standalone
prewarmed run supersedes that ambiguous process exit.

Reproduce the card browser fixture with Node 26.13.1 and the existing runner:

```sh
DEV_BROWSER_PATH=/en/dev/proposal-cards \
DEV_BROWSER_WARM_PATHS=/en/cardano-governance-proposals/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa%230 \
DEV_BROWSER_SPEC=cypress/dev/proposalCards.cy.ts \
CYPRESS_BROWSER=/path/to/chrome node scripts/test-feedback-browser.mjs
```

The shared source-number adapter serializes decimal/exponent input before integer
scaling, preserving the API's existing precision without new binary multiplication
or locale-dependent arithmetic. It cannot restore precision already lost by the
numeric API. Existing money, source-label, theme, shell and translation guards pass.

## Final acceptance evidence

Final local frontend unit suite: 3,199 tests / 337 files, zero skipped or failed.
Backend unit/SQL: 1,454 tests / 148 files, all SQL URL gates enabled on disposable
PostgreSQL 17. Full backend HTTP/e2e: 104 tests, serialized because the real app
migrates its database. Queue unit/SQL: 285 tests, including the action-vote SQL
gate. All pass. Node 26.13.1 and pnpm 12.21.0, four workers except serialized e2e.
Frontend full lint/types, formatting, production build and icon bundle pass;
backend and queue lint/types/build pass, with existing warnings, not errors.
No rule/test/timeout was relaxed. The mechanism-guard mutation was caught by
three retained tests and restored. Browser 8/8 exits 0 after fixture warmup.

Final inline review covers every source, contract, test, fixture, runner and
repo-document change. OCR delegation 1.13.13 supplies review rules; excluded
unit tests are still reviewed manually. GitNexus cannot see this isolated
checkout, so no successful local graph check is claimed. Direct caller searches
and complete git diff review supplement it. No critical/minor/reuse finding
remains in the implementation. Remote CI is not checked or watched. No merge,
deployment, manual job, migration, secret or remote infrastructure change.
