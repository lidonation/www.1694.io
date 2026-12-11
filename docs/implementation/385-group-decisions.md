# Group decisions (#385)

Target: `release/2.0.0`. Presentation and public-record projection only. No new
migration, credential, flag or deployment step.

## Contracts and consumers

`decisionMechanismSchema` preserves the group's `kind`, `title`, `how`, `passed`
and `recordedAt`. `supportsPoll` in `proposalScope.ts` is the single UI predicate;
use it in response/eligibility/dialog consumers (#386 and #387), never infer a
poll from its presence on a proposal. It accepts a missing mechanism and refuses it.
The detail boundary also accepts a missing mechanism so the card can explain it.

`DecisionCard` is the pure renderer. Nonpoll mechanisms get the record's h2 and
statement, not poll data or controls. DAO figures use the existing
`roundReportedFigures` metrics, not constants in the component. The three own
figures are explicitly attributed; per-award votes use `FigureStub`. Statement
links use the shared external handoff. No new MUI or Emotion is introduced;
the old DRep card is removed and the remaining compatibility wrapper requires
an explicit group before querying a poll.

`ProposalDecision` connects the detail page to `useProposalPollTally`. It reads
the tally directly: a mutable poll-presence lookup cannot hide a stored final.
Record-owned provider identity wins; a source document's numeric ID is the only
fallback. No numeric ID is guessed from a chain record. The poll hook validates
proposal identity and a final snapshot name, and consumes the query abort signal.
404 means no poll (`isNoPollError`, never retried) on the detail page and the
compatibility wrapper alike; other failures keep the proposal readable and offer retry.
A cycle/tally state contradiction is unavailable, not an invented final/pending
state. `?view=responses` initially expands the SDK disclosure only for poll groups.

All powers and both share strings come from the API, unchanged. Only responder
headcounts and explicit unknown counts are added. The SVG is decorative because
the same figures are always available as a semantic table. A pending result
renders counts but no percentages, powers or bar, even for malformed/stale fields.
The response list uses only returned rows, marking retained withdrawn responses
in words. It neither creates nor stores a tombstone for a deleted response.

The API record adds `poll.proposalId` and optional `historicalPoll`. Historical
summary projection reads the immutable 19 November research: exact Intersect
2025 action membership, 194 submitted, 40 passed, recorded close, responding
stake statement and source/read date. It does not import historical per-proposal
shares, treat on-chain governance votes as poll shares, or change seeded records.
A provider poll identity supersedes the historical stub. Other groups/cycles/actions
cannot acquire this summary by title or date matching.

## Verification

Node 26.13.1 and pnpm 12.21.0. Disposable PostgreSQL 17 and local Redis only.
Frontend: 376 files / 3,522 tests; backend: 152 files / 1,489 tests; queue:
30 files / 285 tests. Whole applications: backend 104 E2E and queue 2 E2E.
Format, lint (existing warnings only), types and all package builds passed.

Production browser: 10 new matrix cases across 320/768/1024/1280/1536px and
light/dark, each traversing nine mechanism/result states; 12 existing detail
cases also pass. Checks include exact noncomplementary API shares, pending
suppression, retained withdrawals, keyboard disclosure, element/table overflow
and axe including contrast. No test rule, timeout or hook is disabled.
CI runner contracts: 29 passed. The same fixture serves every browser shard.
The new spec's timing is measured at approximately 93 seconds. Six inherited
active specs lacked timing entries; 12-second inventory-median estimates keep
those tests active and the existing coverage guard green, without claiming
these are measured durations.

The full-diff inline review uses OCR 1.13.13 project rules. GitNexus cannot resolve
current page symbols or inspect this isolated checkout, so import/caller and
complete diff review replace unavailable graph coverage. Remote CI is not checked;
no manual job is started or watched.

## Release limits

- No real wallet is connected, no signature submitted, no on-chain transaction,
  live GovTool DELETE or deployment performed. Both withdrawal shapes are fixtures,
  not evidence of the deployed provider's behavior. That release gate remains #390.
- Existing #373/#474 producer/authority limits remain: this widget cannot make
  unavailable live weights or close snapshots authoritative.
- Amaru/DAO/AlphaGrowth deferred cycle dates remain deferred. Fixture coverage
  does not publish those cycles or supply invented dates.
- Penpot pixel parity and native VoiceOver/NVDA passes are not independently
  verified. English messages have a supplemental namespace for #389 overrides.
- The issue has no configured status widget; labels and issue state remain unchanged.
- Human-controlled release jobs: `app-preview`, `production`, and optional
  `weblate_screenshots`. These shared release steps are untouched and not billed again.
