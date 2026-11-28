# DRep voting record API (#319)

Target: release/2.0.0. Development started 2026-11-28T10:08:35Z.

## Sources and applicability

Ticket #319, all 32 notes (system references/description changes), all nine linked
issue bodies; specs 06 profiles section 15.7 and 07 activity sections 5, 5.1, 7.4,
10, 12–14; AGENTS, CLAUDE, GEMINI, README, CONTRIBUTING, release stack decisions,
request validation, dependency upgrade and DRep provenance guides. The referenced
project constitution and .claude/docs/specs are absent; docs/specs is authoritative.
The adjacent shared workspace has other active work; this isolated clone has no
additional project instructions. !654 (#303) is open; its lifecycle rule is the
participation compatibility contract, not a reason to import its unrelated diff.

## Locked contract

GET /dreps/:voterId/gov-actions-votes retains page/perPage and data pagination.
Default page=1, perPage=5, maximum=100. Optional scalar filters `vote` (yes, no,
abstain, did_not_vote), `actionType` (stored snake_case governance types), `status`
(voting_open, ratified, enacted, expired, dropped, unknown) combine with AND.
Unknown filter values return HTTP 400. Unknown keys are stripped.

`totalItems`/`totalPages` count the filtered list of actions, including open ones.
`totals` is unfiltered, closed-only: yes/no/abstain/didNotVote/votes/actions.
Closed eligibility follows #303: latest registration/retirement event at or before
closure epoch, ordered epoch/slot/id. Inactivity does not affect eligibility.
The list also includes actions open during any registration period, plus actual
votes even when registration history is unavailable. Missing lifecycle history
never invents missed votes. A retirement gap excludes actions open only in that gap.
Not-voted rows have `vote: 'Did not vote'`, null vote transaction/time/epoch/rationale.
Row order is vote block time or missed action submission time DESC NULLS LAST,
then action ID; no indexed creation timestamps. Open actions are in no totals.

Each row returns `status`, action `proposal_tx_hash`, `gov_action_proposal_index`,
`epoch_no`, and `rationale: {url, hash} | null` for the latest vote. Rationale is the
chain vote anchor, never proposal metadata or an application-authored record.
Unknown action type and description.tag are null. Unknown vote time and epoch are
null. Add `updatedAt`, `epoch`, `chainEpoch` beside page counts, raw nullable values.

## Requirements and slices

- R1: eligible missed actions across all registration periods and deterministic mixed order.
- R2: closed-only, unfiltered vote/action totals consistent with #303.
- R3: combinable validated filters, five default, bounded pagination including past-end.
- R4: status from lifecycle epochs; unknown type/time remain unknown.
- R5: both sync paths store the vote transaction's anchor, time and epoch, latest wins.
- R6: action transaction/index and latest vote transaction returned.
- R7: dataset freshness plus typed frontend request/hook/compatibility consumers.

Slices: contract; chain persistence and migration; SQL/API query; frontend integration;
final full-package validation and inline adversarial review.

## Decisions and limitations

Question window: defaults asked once; use ticket target and conservative scope.
Tallies (#320), Votes-tab redesign (#331) and publishing (#334) remain out of scope.
Profile summary parity requires !654 to land; no copy of that MR's unrelated work.
Preview/GovTool live comparison is a human rollout gate, not claimed by fixtures.

GitNexus impact: API repo→service→controller (low); hook→Votes page (low); governance sync→process (low). Change detection cannot inspect the isolated clone: connector reports it is not a linked worktree of its server checkout. Local diff/symbol/caller review is required instead.
