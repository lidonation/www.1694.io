# Voter overview (#309)

## Sources and applicability

Target: `release/2.0.0`, starting at 58db26e3 (28 November 2026).
Read #309 and its comments; linked #240/#254/#303/#304/#308/#317/#318/#324/#333/#356;
AGENTS.md, CLAUDE.md, README, CONTRIBUTING, frontend README; specs 03/06/07,
release stack decisions, shared UI controls and the existing voter API implementation.
The referenced `.claude/docs` constitution/template and `.spec` are absent in this
fresh checkout; the checked-in UI/UX specifications govern instead.
Penpot voter board 359d0064-ca98-57ff-ab67-cdd95479598f was read through get-page.
Use the project's existing tokens and shared UI, not a new visual language.

## Locked contracts and requirements

- R1: Shared shell only; Overview/Impact locale-preserving route links with aria-current.
- R2: One shared h1, shortened address in title-xl-mono, full accessible name;
  nonvisual Overview h2 and labelled full-address copy action.
- R3: Exactly two header figures, Live stake and Delegating since. Unknown amounts
  say Not available. Current delegation start uses the explicit current event only.
- R4: Four explicit current target kinds; only human DReps link to a profile.
- R5: History contains target, locale date, epoch and configured-network external
  transaction links, noopener, explicit new-tab/explorer wording. Current follows is_current.
- R6: Pending, failure/retry, not found and genuinely empty states are distinct;
  history-query failure never becomes never delegated.
- R7: Only a matching authenticated stake address shows the own-page shortcut;
  public chain history is stated as public. No email/account name or edit/claim flow.
- R8: Nameless DReps use the shortened ID once in mono, never No name provided.
- R9: Explicit noindex/follow metadata on Overview and Impact; no session-dependent SSR/cache.
- R10: Responsive 375/768/1280/1536, both themes, keyboard-visible controls.

API additive field: `history_available: boolean` on stake-voter responses. Missing
on older responses is treated as available for compatibility. A provider 404 with
no local record is 404; an outage with no local record is 503. Provider data remains
usable when history storage fails, but history renders its own retry panel.

## Decisions and limitations

Question window opened 28 November 2026 ~17:29Z; no answer before timeout.
Use noindex/follow because public financial addresses have low standalone search
value and unnecessary search amplification has privacy costs. Public by URL is not private.
Unknown addresses keep a nonindexed route shell and display not found after API lookup;
there is no fabricated server-rendered record or canonical.

#303 supplies current target/provenance and nullable balance, but no verified lifetime
summary. The current event can supply epoch/date. Lifetime elapsed epochs and distinct
DReps **in all** remain unavailable: local index coverage is not proof of complete
history. Do not infer those totals from list length or wall-clock epoch estimates.
Show an explicit explanatory unavailable caption; full summary acceptance is blocked
on an authoritative API contract. A synthetic current snapshot is not dated by updated_at.

#304 is not implemented in this target; factor a route-link navigation component for
reuse by that ticket, without altering the legacy DRep navigation in this MR.
Impact body is unchanged (#333). Translation/community review (#317), real Preview
wallet/screen reader (#318), explorer preference (#324), and full 1536 rollout (#356)
remain separate; this screen nevertheless supports 1536.

## Verification and integration

The feature was rebased onto bbc23899 after #296 merged. Its new DirectoryStates
fixtures lacked the wallet/current-delegation hooks already required by #297;
the tests now explicitly mock a disconnected visitor, matching the existing directory
fixtures without weakening assertions or changing directory production code.
Review also removed nested rendering ternaries and corrected a nonexistent typography
utility. Legacy hex stake routes retain their original route in navigation while
heading, copy and wallet matching use the normalized reward address.

Runtime for final checks: Node 26.13.1, pnpm 12.21.0, four unit-test workers
(two during the concurrent browser build), PostgreSQL 17 on a disposable local cluster.
No shared database was reset. Remote CI is not checked, retried or watched.
Manual jobs remain `app-preview` and `production`; no pipeline/deploy configuration changes.
New message keys use English fallback in all six catalogs; #317 owns translation review.
Raw Overview and Impact responses have noindex/follow and no canonical. Both are 200
route shells, including unknown records; the public API lookup supplies the not-found
state (404). Neither server output nor public query keys depend on a user's session.

GitNexus impact resolved the data-hook caller as low risk but returned unknown for
route/component reference callers and did not contain the newly merged stake loader.
Its remote checkout cannot inspect this local clone (`worktree is not a worktree of
repo`); detect_changes was attempted, with direct reference and diff review used
instead. No graph-based clean-scope claim is made.

Penpot's two figure values use Source Code Pro, 18px/400, typography d7eec96e;
`type-mono-large` is the matching existing utility (not an invented mono-title variant).

### Final local evidence, 28 November 2026

- 1,353 frontend, 678 backend and 128 queue unit/SQL tests pass; all package types,
  format checks, lint (zero errors; existing warnings) and builds pass locally.
- Final production voter browser spec: 11/11, retries disabled, including axe on
  main, 18px figure token, one-line mobile heading, both themes and all four widths.
  A separate rendered matrix at the exact eight sizes/themes has no overflow or axe
  violations; actual 1536px and 375px renders were inspected.
- Complete Chrome 159 run reached the existing wallet session-recovery spec and
  hung after its first case. A fresh Chrome run reproduced the second-case hang.
  The unchanged two-case spec and the three remaining wallet specs pass in Electron
  (22 tests). The final voter and CIP reader specs pass together in Chrome (31 tests),
  with the harness's isolated archive fixture and pinned CIP cache restored.
  No complete single-browser full-run pass is claimed; Chrome session recovery is
  an explicit environment/acceptance limitation, not a skipped or weakened test.
- Real-browser axe caught the short/full-ID label mismatch that jsdom did not;
  accessible link names now include both the visible abbreviation and full ID.

The target advanced again with #310 before the first push. The branch was rebased
onto f1d3c1ef, preserving both #309 and #310 roadmap entries. The new frontend full
unit suite passes 1,374 tests with types/lint/format green; earlier broad browser
evidence is distinguished from the final-target browser checks in the MR.

Final integration target: 1b7e6ddf (#320), before first push. Kept both release-note
and roadmap entries. Its upstream directory test mocks supersede the equivalent
local fixture correction, so that test file is no longer in this MR's diff.
Final-target checks: 1,374 frontend, 737 backend and 128 queue tests pass.
