# #329 Timeline implementation contract

Started 2026-11-30T04:50:05Z. Base/target `release/2.0.0`.

## Sources and scope

Read #329 body and its non-system amendments; retrieved all 73 notes and all 21 directly associated issues/comments, with relevant dependencies checked against their current implementation contracts; current AGENTS.md, CLAUDE.md, root/frontend READMEs, CONTRIBUTING.md, release stack spec, API implementation and contract, profile frame/server lookup, compact governance card, formatters and external links. CLAUDE's `.claude/docs/project-constitution.md` and `.claude/docs/specs` are absent; tracked `docs/specs/ui-ux/07-activity-and-governance.md` and #329 are applicable. The approved #443/#454 specification and fixture prototype supersede the ticket's older load-button instructions. No design source writes. #330 full-page states, #444 indexing and #448 API/performance implementation remain separate.

## Requirements / slices

| ID | Contract |
| --- | --- |
| R1 | One responsive semantic list, date above below 768px and beside rail above it; token styles, no MUI Lab/Emotion |
| R2 | Truthful chain/freshness line and Preview label |
| R3 | URL-only va/d/n toggles, all by default/last off, profiles only all, matching-record count announcement, reset cursor |
| R4 | Newest-first epochs, dates/current/count by events, empty runs collapsed; shared sticky group and optional count |
| R5 | Compact vote h4 with contextual links; notes preview/visibility and distinct non-chain styling |
| R6 | Join/leave/stake changes, truthful optional target context, signed historical amounts, voter links |
| R7 | Bundle expands in place largest first, ten at a time, controlled list, focus retained/restored on collapse |
| R8 | Chain profile registration/update/retirement links and site claim without transaction |
| R9 | Bidirectional automatic paging, whole API epochs, one flight per end, de-duplication, prepend anchoring, local error/retry and polite added counts |
| R10 | Viewport epoch replaceState (no history growth), public server-rendered opening, focus/scroll to shared heading, nearest later fallback and Back to latest |
| R11 | Pause and footer exit, keyboard clearance, reduced motion, no automatic focus changes on loading |
| R12 | No reader request parameters; session-key isolation, cancellation, no prior private entries on account changes; SSR anonymous only, no-store |
| R13 | Closed Reading disclosure, list-first sticky side column that fits short viewports without nested scrolling |
| R14 | Four independently loaded figures with numbers/decorative bars, stable six epochs/zeros; local loading/failure/retry via #448 |
| R15 | Automatic options: delegation-only, no chips/votes/notes/profile/owner controls, option-specific start line and only delegation figures |
| R16 | Data-only reusable entries: optional DRep line and all-entry times; contextual link names and non-overlapping targets |
| R17 | Range/end lines from API, registration/earliest/automatic fallback; unplaced-votes notice only when appropriate |

## Locked interfaces

- `TimelineFeed` receives id, optional anonymous initial page and opening cursor; no reader identity in transport.
- `useGetDRepTimelineQuery(id, filters, minItems, {initialCursor, initialPage})` retains legacy result aliases, exposes directional fetch/error flags and first page.
- `TimelineEntry`/`TimelineEpochGroup` take data props; entries never fetch the Timeline API. Optional `drep` and `showAllTimes`; group `showCount` defaults true.
- #448 owns `/activity/figures`, `useGetDRepTimelineFiguresQuery(id, listRevision?)`, public revision-keyed contract. No invented duplicate endpoint.
- SSR seed contains everyone-visible notes only, fetched without cookies/authorization, discarded for any signed-in session. No shared private cache.

## Decisions / limitations

Question window opened at 04:52Z. Target explicitly supplied by ticket. Conservative scope boundary as above; all later approved position rules apply. The indexed connector lacks recent shared symbols: inspect current local usages as well; no claim that absent graph edges prove safety. Native issue association must not introduce auto-close; retain non-closing Refs if unsupported.


## Implementation and integration

The implementation reuses the independently developed #448 figures API/query. Its commits are inherited on this branch, not duplicated or billed as #329 development. Merge !707 before this MR; its production-like performance-budget acceptance is outside #329. #444’s canonical `deltaLovelace` and `stakeAfterLovelace` fields are consumed without guessing a live balance. The old, now-unreferenced desktop/mobile/waterfall tree and loader are removed; the MUI Lab package itself remains for #402’s dependency removal.

Current native source: read page 16 on 30 November 2026 (67,550 objects); inspected main, expanded delegation and #454 shared-position board content. The native renderer checked three Timeline samples plus its Home/Read-me context samples: no paragraph overflow or renderer errors. This is not a complete visual-parity or screen-reader sign-off.

Privacy: anonymous SSR and signed-out browser reads explicitly omit cookies and authorization, including same-origin pending-logout reads. A restricted-note response is also withheld client-side when no active authenticated generation exists. Initial anonymous data is not reused after any identity transition. The event query remains zero-retention after observer disposal; public figures retain their separate #448 key/cache. Native position updates do not enter the query key; filtering resets the query’s opening cursor without remounting the chips.

The side column always mounts its independent public query even when hidden by a list state. #329 replaces #448’s interim chartless panel with the drawn four figures, decorative labelled bars, reserved-height loading/error/retry and separately truthful source time/coverage. Delegation changes are two aggregate bars over six epochs, not six per-epoch pairs (spec 16.1). English is the source catalog; all five other catalogs contain explicit English placeholders for #336’s translation/community review, not completed translations.

## Verification and scope limits

- TDD red/green: URL/group model, canonical stake-after display, anonymous cookie omission. Retained tests cover public server seeds, future/unknown cursors, renewed/switching sessions, audiences/origins, exact bundle ordering, optional shared attribution/time/count, whole-record figures and agent-visible chips.
- The production route browser harness serves a local deterministic API and renders the actual application, not the design prototype. It reads script-stripped shared-position HTML, then tests two-way paging, both retries, anchored prepend with native anchoring disabled, URL copying/reopening, Back leaving the page, reset/last-chip announcements, Reading keyboard access, options, stalled figures, fixed panel height and footer containment.
- Browser geometry matrix: 1280/768/375/320px, light and dark; extra 1280x600 side-column check. Browser screenshot height can be cropped by Cypress’s outer Electron window; geometric assertions use the document viewport. Native Safari/Firefox, screen-reader speech, translations, live chain/backfill and remote deployments are not verified here. #330 remains responsible for its complete loading/empty/failure/stale/incomplete-state presentation; this MR supplies functional boundaries and end retries only.
- Full frontend formatting, lint, both TypeScript projects and the suite pass locally. Existing unrelated lint warnings remain; no warning in a changed Timeline source is ignored. Remote CI is not manually triggered, retried, watched or treated as locally verified.
- The generic SDK toggle’s proposed state is cancelled while the URL owner navigates; the next pressed state still comes only from the address. This avoids a false controlled-state warning without inventing optimistic filter state.

## Decisions and remaining release gates

- Missing `.claude/docs` guidance is recorded above; current tracked specs and explicit ticket amendments govern.
- No automatic issue-closing keyword, approval, merge or deployment. Native non-closing issue association is verified through GitLab read-back when available; otherwise only `Refs` is claimed.
- Pending: !707’s own budget acceptance/merge; #347 note destination page and #335 owner rationale flow are separately owned, as the ticket specifies. #336 translations and #337 live-network/screen-reader acceptance are not claimed complete.
- No new environment variable or operator action for #329. Shared release deploy jobs remain human-run and are not billed twice.


## Final review corrections

- Prevent reuse of an unfiltered anonymous seed for a new filter key; the retained test starts from the latest seed and asserts a real filtered request and its whole-record count.
- Anonymous fetches omit credentials even for same-origin API endpoints. Only an active authenticated session generation can render restricted note entries.
- Automatic-option SSR ignores hand-edited Show categories and requests delegation history only.
- Filter edits use Next's external History integration, while scroll-only cursor edits preserve router state. This updates Show from the URL without an unnecessary server-navigation fetch. Disclosures and explicit end retries retain focus; hidden retained route trees are not used as global heading targets.
- The shared-heading lookup is scoped to the current feed ref. Production Next retains inactive route DOM, so document-wide ID lookup can focus a hidden heading; the production browser suite now tests exactly one visible feed and scopes its queries accordingly.
- Project OCR rules were applied: explicit display decisions rather than nested ternaries, strict null checks, shared route helpers/constants and no newly introduced MUI/Emotion styling. Existing loose comparisons in unchanged backend methods are outside this change.

## Reproduce production browser verification

The harness starts only a local fixture API and its own application process, and tears both down. Build-time public API configuration is explicit when reusing a production bundle; the fixed loopback port must match. These are test values, not deployment configuration:

```sh
NEXT_PUBLIC_BASE_URL_API=http://127.0.0.1:55441/api NEXT_PUBLIC_NETWORK_ID=0 NEXT_PUBLIC_NETWORK_MODE=preview NEXT_TELEMETRY_DISABLED=1 pnpm --dir frontend build
TIMELINE_BROWSER_REUSE_BUILD=1 TIMELINE_BROWSER_API_PORT=55441 pnpm --dir frontend test:timeline-browser
```

The normal development-mode harness is `pnpm --dir frontend test:timeline-browser`. Final acceptance used the production bundle to avoid an unrelated Next development-tools/Cypress screenshot error. The suite performs 20 journeys, including eight width/theme cases under reduced motion, 44px non-overlapping vote-link targets, both paging failures, exact prepend anchoring, Back, copy/reopen, both desktop/mobile stalled-figures panel heights and short-window/footer access.

Final local verification: 2,128 frontend tests, 918 backend tests, 223 queue tests and 33 targeted Timeline HTTP/performance checks pass. Frontend format, lint (no errors; unrelated legacy warnings), both TypeScript projects and production build pass. Backend lint and types pass. Backend/queue SQL checks used a fresh local PostgreSQL 17 cluster, removed after verification; no shared database was reset. These are local results, not remote CI or live-source acceptance.


Delivery conventions: the repository has no `.gitlab/merge_request_templates` directory. The MR uses the implementation workflow's required sections. UNRELEASED remains 2.0.0 because this is already scoped to the in-progress release/2.0.0 release, not a separate 2.1 release. The user-facing changelog is updated.

A final boundary regression keeps the unplaced-votes explanation visible when the Votes filter has no timed matches; missing registration uses the API earliest-activity epoch. Both cases are retained in `TimelineRecordBounds.test.tsx`.

## Review fixes (30 November 2026)

An adversarial review of the #329 delta (`596ff8fc..f9c880a1`; the inherited !707 commits are reviewed on !707) found and fixed:

- Signed-out paging and filters called `AbortSignal.any`, which Safari before 17.4 lacks. `src/lib/abortSignal.ts` `withTimeout` falls back to a linked controller.
- The server opening could chain up to four reads of 5 s each. All reads of one opening now share one 5 s deadline; past it the page renders unseeded and the browser loads the list. Both anonymous paths share `getAnonymousTimeline`, which also rejects a page without an epoch list.
- Contextual subjects were appended to the visible text of external vote links. They now extend only the accessible name through the `governanceReference.withContext` message.
- Net amounts in bundles and figures use the same typographic sign as single entries (`SignedAdaAmount`). Voter links, Show categories, delegation types, voting-option ids and the range minimum come from their shared helpers and constants; the unplaced-votes link sits inside one translatable message.

Local verification after the fixes: frontend format, lint (no errors), both TypeScript projects, the Vitest suite, the production build and the 20 production browser journeys pass.
