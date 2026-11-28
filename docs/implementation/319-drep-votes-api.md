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
It is null, with `totalsReason: registration_unavailable`, when lifecycle history
is missing. Known empty windows return zeros and `totalsReason: no_closed_actions`.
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

## Chain provenance and rationale content

Both sync paths read the exact vote transaction via the existing gateway client:
`GET /txs/:hash/cbor`, `GET /txs/:hash` and `GET /blocks/:hash`. The upstream
Blockfrost schema has no anchor in either votes response. CBOR supplies the
matched key/script DRep + action transaction/index + vote's own anchor. Its body
hash must equal the requested transaction hash. Cache at most 100 transactions
per worker invocation; no direct provider bypass or full-resync command.
A stored vote that already has its transaction, position, anchor read, time and
epoch makes no provider call on later runs; only its voting power is refreshed.
The same proposal/voter row is replaced only at a newer or equal slot/transaction
position. A legacy row without position is resolved before accepting an older
replay, even if its previous time was null. Removing an anchor clears both fields.
The API still deduplicates aliases. Existing tallies are preserved for #320.

The per-DRep worker records `drep-votes:last-success` only on successful completion
inside the batch transaction, with the initial provider epoch staged across
resumptions. Failed/deferred runs do not advance it. The API caches that public
marker and validated provider tip for 60 seconds. No account data enters it.
Until the first completed run after rollout, provenance is null, not fresh.

The compatibility card uses `GET /dreps/vote-rationale?url=...&hash=...`, never
the legacy unconstrained metadata URL proxy. The existing MetadataFetcher pins
public DNS addresses, bounds redirects/time/bytes and restricts schemes. Content
must match the anchor's Blake2b-256 hash before JSON is returned. Only a url/hash
pair recorded on a stored DRep vote is fetched (404 otherwise, via a partial index
on `anchor_hash`), so the endpoint is not an open fetch proxy. Verified content is
kept in a 200-entry in-process cache. Fetch/hash/parse failures return 502, show
unavailable and never remove or replace the original stored anchor.
HTTP/private anchors remain recorded but cannot be fetched by this hardened path.
IPFS content needs the already-supported HTTPS gateway configuration.

## Verification and rollout

Local PostgreSQL tests use disposable session-local tables, not a deployed DB.
All three package suites, types, lint and production builds were run. Tests use
six workers per package, sequential package suites, so concurrency never exceeds
six. The endpoint repository test proves two DB queries, not one per row. CBOR
matching is tested with real key/script vote transactions. SQL tests exercise
retirement gaps, re-registration, latest aliases, null dates/types, filters,
past-end pages, same-block replacement, anchor removal and migration rollback.
No custom high-risk parser was added: CSL and Zod retain the parsing boundaries.

Two pre-existing PostgreSQL fixture omissions were repaired exactly as in !654:
metrics lacked a temporary sync_state table and outlook votes lacked block_time.
No test is skipped to obtain green. The optional SQL suites were enabled locally.
Manual pipeline jobs remain app-preview and production, neither triggered. Before
workers use the columns, deploy the backend migration; normal startup runs it
outside development. Do not overlap old/new writers during the rollout, since an
old worker has no chain-order replacement guard. Roll back worker/API versions
before migration down. Never reset remote DBs or force-sync as a smoke check.

Required human acceptance: verify gateway CBOR/block support on Preview, compare
one DRep with GovTool (including a missed action and a rationale anchor), and check
the actual vote transaction URL/hash. Screen-reader/design/translation acceptance
of the rebuilt Votes tab belongs to #331/#336/#337, not this API compatibility pass.
This MR is not deployed. The profile totals match !654's lifecycle calculation
once that MR lands; source branch is not stacked and includes no unrelated diff.
Native Development linking is not assumed from the branch name. Retain a non-closing
Refs and verify related-MR read-back; never add a closing keyword or change project
closing settings.

Inline review uses OCR v1.13.13 rules plus manual review of tests/docs that OCR
excludes. The lockfile is inspected for the one exact CSL dependency, not treated
as application code. No additional review time entry is created by the inline
review. Full-file coverage and check results accompany the delivered HTML report.
