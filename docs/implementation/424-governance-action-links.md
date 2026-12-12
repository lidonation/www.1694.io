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

## Final verification

Application head `d1c6b479`, on release `41865105`; later commits only record
acceptance and correct the Cypress journey. Node 26.13.1 and pnpm 12.21.0.

- Red acceptance run: 14 failing tests, 60 passing, before implementation.
- Full final `pnpm test --maxWorkers=3`: 373 files, 3,492 tests pass.
- `pnpm typecheck`, `pnpm lint`, `pnpm format`: exit 0. Lint retains 81 existing
  warnings and no errors. Cypress types were checked again after journey edits.
- Preview-configured `pnpm build`: exit 0. `NEXT_PUBLIC_BASE_URL_API` uses the
  existing loopback fixture on port 19460; no real backend or wallet is needed.
- `pnpm test:governance-action-routes` with native Chromium 159: 44/44 pass
  (routes 9, action 19, Who voted 6, proposal routes 10), retries zero.
- New browser journeys save GovTool, close Preferences and its parent account
  menu with native Escape, follow the mandate link and inspect the head at 375
  and 1280px in both themes. Preferences deliberately restores focus to that
  still-open menu; an outside click dismisses it rather than activating a link.
- Initial script-stripped HTML has the public H1, canonical, description and
  deterministic link set, even when local storage chooses an external view.
  Canonical destinations return 200 directly, with no locale-bootstrap redirect.
- Builder tests cover both networks, all three choices, one/two-link places,
  equivalent current-action IDs and unchanged voting/explorer destinations.
- Inline full-diff review: all 22 changed files, including 11 OCR exclusions,
  reviewed with OCR 1.13.13 project rules. No remaining findings. GitNexus cannot
  see this isolated checkout; its empty diff is not verification of local scope.

An earlier baseline proposal-list assertion failed without this change and was
fixed upstream before final verification. Earlier browser failures were fixture
or journey setup errors, not waived assertions. Idle verification waits and
superseded setup attempts are excluded from development time.

No remote CI was manually triggered, retried or watched. No merge or deployment.
Release operators retain app-preview and production, plus a deployed-network
Preferences-to-action smoke check. Optional Weblate screenshots belong to the
later translation pass. Native screen-reader and exact Penpot pixel parity are
not claimed; the current tracked specification supplies this slice's contract.
