# Timeline states (#330)

Started 2026-11-30T09:27:16Z. Target: `release/2.0.0`.

## Requirements and delivery contract

| ID | Requirement | Verification |
| --- | --- | --- |
| R1 | List-shaped loading; first settled failure is an in-tab panel with retry; frame and filters remain usable | TimelineStates.test.tsx, timelineStates.cy.ts |
| R2 | API-wide hasActivity/matchingEventCount distinguish no activity and no matches, even with empty epoch groups; no pagination/column in either; clear filters | TimelineStates.test.tsx, timelineStates.cy.ts |
| R3 | Keep entries during older/newer loading/failure; retry at the failed end; polite announcements | Existing timeline.cy.ts, TimelineStates.test.tsx |
| R4 | More than 24 hours OR two epochs behind is stale; retain content and offer Check again; source times stay independent | timelineStates.test.ts, TimelineStates.test.tsx, timelineStates.cy.ts |
| R5 | One missing-action-details warning; reuse incomplete cards; unknown delegation destinations do not trigger it | timelineStates.test.ts, TimelineStates.test.tsx, existing TimelineEntries.test.tsx |
| R6 | Bad cursor is not silently replaced by latest; recovery offers Back to latest; preserve documented future-epoch fallback | publicTimeline.test.ts, timelineStates.cy.ts |
| R7 | Independent figures heading/error/retry, list and reading unaffected; 375/1280px and dark, large counts | Existing TimelineFigures/TimelineNumbers tests, timelineStates.cy.ts |
| R8 | New message keys drafted in all six catalogs | messages.test.tsx and production build |
| R9 | Claim events complete only with verified source/range coverage | BLOCKED: #447 does not supply a verified coverage contract on the target branch |
| R10 | Independent-figures database/provider and cold/warm cost budgets agreed and verified | BLOCKED: #448 owns deployment-representative measurements and budget agreement |

## Decisions

- Reuse StatePanel, Alert and LoadingPlaceholder from #253 and the already
  integrated #329/#448 Timeline. No new MUI, Emotion, API fields or history repair.
- Never infer historical completeness from a present entry or from a missing
  metadata title. The warning explicitly says coverage is unverified. This is
  an interim warning, not acceptance of the ticket's full Details missing state.
  Do not approve go-live or replace the required completeness statement with it.
- Keep separate list and figures source timestamps, as required by the later
  29 November decision. The list stale notice does not date the figures.
- A malformed cursor is preserved for the client error/recovery state. If an
  in-range cursor request fails, the server must not seed the latest range.
  A known future epoch retains the explicitly labelled #329 latest fallback.
- No speculative completeness field: integration needs #447's verified event
  set, range and reader scope rather than a client boolean.
- Translation drafts require native-speaker review in Weblate. #459's glossary
  files are not present on this target; existing localized Timeline vocabulary
  was reused. Glossary-guard acceptance remains dependent on that work.

## Sources and constraints

Read #330 and all its comments; linked #241, #253, #269, #296, #304, #306,
#321, #327, #329, #447, #448 and #459 and their comments; AGENTS, CLAUDE,
CONTRIBUTING, README, frontend README, localization guidance, stack decisions,
UI spec 07 state matrix/side-column rules, spec 05 stale rule and the independent
figures contract. Referenced `.claude/docs` and `.spec` guidance is absent in this
checkout. No additional package agent guides exist.

GitNexus cannot resolve the current TimelineFeedSession/getPublicTimeline symbols;
its frontend request symbol has one known caller and LOW reported risk. The
connector's detect_changes inspects another checkout and reports no changes,
so it is not evidence about this diff. Direct diff/caller inspection and local
regressions are the review evidence. No remote CI was manually run or watched.

Native issue association is not inferred from a branch name. Only non-closing
`Refs #330` is used. Project auto-close is enabled, so no closing keywords or
risky native development-link workflow is used.

## Verification commands

Run from frontend:

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm test --maxWorkers=4
pnpm build
TIMELINE_BROWSER_SPEC=cypress/dev/timeline.cy.ts pnpm test:timeline-browser
TIMELINE_BROWSER_SPEC=cypress/dev/timelineStates.cy.ts pnpm test:timeline-browser
```

The browser harness starts and stops only its own Next/API processes. New state
coverage uses 375px and 1280px, including dark, explicit server errors, empty epoch
groups, filter reset, missing titles, stale source dates, figures-only retries and
1,338 votes / five-digit delegation counts. This is not screen-reader testing,
pixel comparison with Penpot, or deployment-representative performance evidence.
