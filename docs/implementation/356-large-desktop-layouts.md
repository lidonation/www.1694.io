# #356 — Large-desktop layouts

Started: 2026-12-02T12:33:58Z. Target: release/2.0.0. Notes excluded.

## Sources and decisions

Issue #356 and all its notes, related issue descriptions and human discussions;
AGENTS.md, CLAUDE.md, CONTRIBUTING.md, frontend README, release stack decisions,
UI specs 03–07 (especially each 1536 subsection), generated tokens and current
page/test patterns. No .claude constitution/spec directory is present in this
checkout or its isolated project parent. Ticket and checked-in specs supply the
contract. The graph lacks several current React symbols; supplement with direct
import/call-site searches, never interpret missing graph edges as safe.

The detailed Delegators rule wins over the contradictory recommended test:
its share sorts using Stake; directory share and Change are not sort buttons.
No API shape changes, extra breakpoint, modal widening, Notes work or deployment.
No native issue association until a safe non-closing relationship is verified.

## Requirements and slices

| ID | Contract | Slice |
| --- | --- | --- |
| R1 | Shared container 1440 at 1536; cap1200 at1535; header/footer/breadcrumbs align48 | layout |
| R2 | Home activity952 + Learn464; opening7/5, prose620/search460 | layout |
| R3 | Readers720 centred at408, contents256, CIP source296 absent on loading/error | layout |
| R4 | System message640, three loading cards; forms720/dialogs480/preferences and rationale560 unchanged | verification |
| R5 | Directory8 columns, identity484, share total includes automatic options, Change separate, 6 columns below wide | tables |
| R6 | Profile statement656; side cards348 in shortest-column order, frame/four figures stable | layout |
| R7 | Delegators6 columns; share2 decimals sorts as Stake; date/epoch split, duration571 ·23epochs,24/page | tables |
| R8 | Voter Overview464 +952, same DOM order | layout |
| R9 | Votes/Impact/Timeline main1092 +gap48 +side300, timeline sticky24 | cards |
| R10 | Full card556/440 split only with tally; source order retained, rationale stays left | cards |
| R11 | Compact vote/note two equal columns only with excerpt, clamp4; no words single-column | cards |
| R12 | Boundary/state/light/dark/overflow/reading/focus regression and verification loops include1536 | verification |

## Locked shared contracts

Percentage inputs are indexed ADA values (not lovelace). Null, invalid, negative,
non-finite or non-positive denominator yields an em dash, never zero. Directory
uses metrics.votingPower.total, never a filtered page sum or DRep-only total.
Delegators uses the current profile frame's voting power, not a row/page sum.
Directory precision: zero0%, tiny<0.01%, below10 two decimals, otherwise one.
Delegators precision: two decimals (tiny<0.01%). Locale controls number rendering.
The share column's sorting aliases the existing power URL/API key.

Card splits preserve their current DOM reading order and are CSS-only. Profile
masonry retains DOM order while measuring card heights for shortest-column visual
placement, with an ordinary grid fallback before measurement/without JavaScript.

Graph detect_changes cannot read this isolated clone (remote service rejects it as not its worktree); local git diff/import review is required.

## Integration findings addressed

- The detailed Delegators share sorting rule was adopted after the question window.
- Rationale dialogs were 640px: corrected to the specified 560px.
- Delegators must reuse the profile record query, not ProfileOverviewContext:
  that context is provided only on the Overview/Profile route.
- The Voter Overview uses twelve fractional tracks, not fixed 464/952 tracks,
  so a classic scrollbar cannot introduce horizontal overflow. At full 1440px
  content these compute to exactly 464/952 with a 24px gutter.
- The CIP source card is immediately after title/subtitle in source order,
  per #356; the previous body-before-source test is deliberately updated.
- The rendered note link initially auto-placed above its title: explicitly
  place it in row3 of the split card without moving DOM nodes.
- Empty tally components must not trigger the two-column form.
- Review/hosting/submission retain a 720px inner measure at wide widths,
  accounting for their existing padding. Smaller layouts are unchanged.
- Browser checks account for the actual client area after a classic scrollbar;
  the margin is still 48px, and the maximum content width remains 1440px.

- The full identity/Delegate/four-figure presentation was previously limited to
  Profile. Reuse that same presentation around Timeline, Votes, Delegators and
  Notes via an optional tab-content contract. Notes body layouts are unchanged.
  This corrects the explicit five-tab frame requirement without copying chrome.

## Local verification and limitations

- Final integrated frontend:2,932 tests passed in306 files, six workers.
- Final integrated Chrome desktop:12 journeys passed using persisted light/dark
  preferences, 1535/1536 boundaries, no horizontal overflow, exact columns,
  native Tab order, all-five-tab shared frame, fixed dialog/form measures,
  empty-tally/no-excerpt forms and no surplus card rows.
- Production edit/review/hosting/submission:70 journeys passed, including1536
  exact720px form checks, before the independent #353 target merge.
- The final production public profile runner checks direct script-stripped HTML,
  public requests without credentials, all tabs, locales, owner/public states,
  narrow/wide layouts and native keyboard. Final integrated result:69/69 passed, plus native Chrome Enter/Escape and
  figure-focus definition acceptance.
- Latest backend:1,260 passed,125 conditional skips; queue278 passed,one skipped.
  Their lint, types and builds passed with disposable PostgreSQL. No backend or
  queue files are changed by #356, and #353 adds frontend changes only.
- Final frontend format and both type projects passed; lint0 errors,81 existing
  warnings. Browser fixtures use synthetic local records, not chain evidence.
- Live Penpot comparison, native-screen-reader execution, live-wallet
  transactions and native-language approval of the new labels are not claimed.
- No remote CI polling/triggering, manual pipeline jobs, merge or deployment.
- GitLab exposes only label-based board columns, not a work-item status widget.
  Issue labels are unchanged; leave the existing In Progress label untouched.

## Latest target integration

Rebased before first push onto ef705354 (#353 wide Notes). Retain its
DEV_BROWSER_WIDTH-controlled browser setup; this ticket's runner requests1920
instead of replacing the shared hook. Retain its noteDialog sizing and Notes
body changes unchanged. Re-run the frontend suite and both desktop/public
production checks on the integrated tree. A detached, owned verification
worktree keeps production build assets separate from the dev browser server.

## Final review

All changed files reviewed with OCR1.13.13 selection/rules plus direct diff review,
including default-excluded tests. Zero open critical, minor or reuse findings.
The final retained browser captures use persisted theme preferences and wait for
rationale content, not manual theme mutation during stitched screenshots.

Production fixture corrections retain actionability: mobile section selection is
native End/Enter, the wide return journey asserts the visible Epoch cell, and an
explicit unavailable-note404 fixture verifies Back/return without uncaptured API
traffic. No forced clicks, retries or test skips were added.

Traceability: R1/R2/R12 browser matrices7a956cd6; R3/R4/R8/R9/R10/R11
layout1b81cbc3; R5/R7 tablesf02f95fb; R6 profile framef31cf6e5 and masonry1b81cbc3;
R4/R10 regression guards5ecae9d9. Final test fixtures2b54e931 and browser sizing
96ba678d. The MR and HTML handoff carry the full requirement/test/commit table.

Commands retained: frontend pnpm format, pnpm lint, pnpm typecheck,
pnpm test --maxWorkers=6, node scripts/test-large-desktop-browser.mjs and
node scripts/test-profile-browser.mjs. Use an owned detached verification
worktree for production while the dev server runs, install its dependencies,
and remove it with git worktree remove followed by git worktree prune.

Backend/queue SQL checks use only a disposable local PostgreSQL database through
TIMELINE_TEST_DATABASE_URL, METRICS_TEST_DATABASE_URL and QUOTA_TEST_DB_URL.
Never point those checks at a shared database. Stop the owned service afterward.
