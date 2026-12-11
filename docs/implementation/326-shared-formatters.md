# Preference-sensitive value formatting

Refs #326. Started 2026-11-29T11:39:19Z. Target `release/2.0.0`.

## Requirements and locked contract

- R1: Ada list follows store, headline compact, signing full; exact values on focus/hover and accessible. Preserve up to six ada decimals, never round away lovelace.
- R2: Date or elapsed relative time, exact ISO datetime and focus/hover disclosure; epoch beside either style. Use supplied chain epoch; unknown epoch is labelled unknown, never guessed from a timestamp.
- R3: Time of day UTC or browser IANA zone, always named; deterministic UTC on server and initial hydration.
- R4: Active route locale through Intl, no fixed locale in consumers; defaults owned by preferences store only.
- R5: Default SSR/first hydration match, then browser preferences; instant preference updates; relative minute interval with no live announcements.
- R6: Adopt across existing screens without restyling; directory/profile/home headline figures remain compact. Inventory exceptions explicitly.

`lib/valueFormatters.ts`: pure functions take locale and relevant preference explicitly.
`components/formatting`: `AdaAmount`, `DateValue`, `TimeOfDay` read the existing
store with `usePreferences` and locale with `useLocale`. Amount context is
`list | headline | signing`. Inputs use ada, not lovelace; instants use ISO or
milliseconds, never implicit seconds. Invalid inputs render the existing dash
convention. Dates accept a chain epoch when available. Exact amounts retain
six fractional digits when necessary, at least two for monetary presentation.
No new dependencies or styling system.

## Sources and decisions

Ticket #326 and comments; dependencies #251/#323, design #241 and directory #292;
current spec 04 section 15; root AGENTS/CLAUDE/CONTRIBUTING/README, frontend README,
localization guide, spec 07 stack decisions and existing preferences contract.
`.claude/docs` constitution/templates are absent; current merged specs apply.
No applicable nested agent instructions or adjacent project plans were found.
Existing SDK tooltip handles hover, focus and Escape. Native time provides ISO.
No calendar scheduling or civil-date arithmetic: relative values represent elapsed
seconds/minutes/hours/days, localized by Intl.RelativeTimeFormat.
The five-minute question window elapsed with ticket scope and target unchanged.
Native non-closing issue association will not be attempted without verified safe
instance closing semantics; retain textual Refs.

## Adoption and retained calls

- List: vote tallies, timeline/delegation events, proposal requested ada, treasury
  breakdowns, and delegator rows. Counts and non-ada preferred-currency values
  remain ordinary locale numbers, not ada.
- Headline: home/directory/profile voting power and balances, voter live stake,
  connected-wallet/claimed-profile/delegation headline summaries and calculator.
- Signing: protocol deposit and own-DRep retirement refund in confirmation and
  its persisted review summary. Rich catalog amounts use the same exact-value
  component, retaining all six lovelace decimals and ignoring Short. Raw signing
  conversion uses bigint decimal strings, never a Number round trip.
- Dates: home activity/provenance, directory provenance, timeline events/epoch
  ranges, voter history/since, delegator dates, proposal creation/edits/comments,
  profile draft notice. Existing separate epoch columns remain; unknown epochs
  are named unavailable rather than inferred from wall-clock dates.
- Time: vote/delegation event times, directory provenance, owner editor save
  status and Preferences examples. Exact-date tooltips explicitly name UTC.
- The only component calls retained to the four named legacy helpers are two
  `shortNumberWithAnnotation` calls in `atoms/DRepMetricCard.tsx`'s exported
  `AnimatedOdometer`. Repository search finds no consumers; it is a generic
  animation, not a visible ada presenter. Its unrelated animation API is unchanged.
  The helper definitions (and `formattedAda`'s internal call) remain exported in
  `lib/utils.ts` for compatibility; no visible screen calls them. The old
  `voterDate` pure helper is similarly retained for compatibility tests, not used
  by a screen. Native dates used for API serialization, metadata and datetime
  attributes are not preference-sensitive presentation.
- Existing MUI/Emotion, images, English copy and styles remain as they were;
  no redesign, dependency, server API, preference storage or CI change.

## Local verification

Pinned Node 26.13.1 / pnpm 12.21.0. Frontend format/types/build pass; lint has
zero errors and 127 existing warnings (legacy image/copy files are not redesigned).
Backend 770 tests pass with 34 existing skips; queue 125 pass with three existing
skips. Both type checks, backend production build and queue build pass. Database
and Redis integration tests require dedicated services and are not run; no server
code changed. Final frontend/browser counts and review are recorded in the MR.

The isolated release index was refreshed; shared helpers carry high/critical
upstream risk and every adoption site received a pre-edit impact query. Unresolved
symbol hits were checked with current source searches instead of treated as safe.
No preference, clock or locale data is transmitted to the API. No deployment or
remote CI trigger/watch is part of this run.

### Final review and browser boundaries

The final functional head is `ab43a8bf`. Frontend unit verification passes
206 files / 1,847 tests with six workers. Inline `/lido-pr` reviewed all 70 changed
files with OCR 1.13.13's rules, including its 16 excluded test files. No files
were skipped and no unresolved code findings remain. Review fixes include exact
ARIA semantics, noninteractive hidden chart text, missing-value/epoch retention,
raw lovelace precision, one ada prefix, and indirect fixed-English note/vote dates.
The legacy-call guard also covers notifications and `toDateString` bypasses.

The broad active inventory attempt used the same production build/fixture
lifecycle as `ci/run-browser-tests.mjs`, Chrome 158, `video=false`, `retries=0`
and isolated ports 3326/8326. It completed 33 of 38 specs: 365 tests passed and
53 failed in completed-spec result tables. The SessionEnded 375px case then
passed, but the 1280px case stalled for over three minutes and was stopped.
Four later specs did not run in that attempt. The owned runner, frontend and
fixture API were torn down.

Failures outside the formatter diff: 48 About-page cases expect the old GovTool
root rather than the configured preview registration URL; two accessibility
loading cases issue unstubbed governance-participation requests; account-menu's
editor issues an unstubbed metadata-limits request and its cleanup hook fails;
one system-loading selector and one theme-color assertion fail. The existing
#323 note documents the same SessionEnded stall on untouched release. This run
did not rebuild a second untouched baseline; the broader failures are not claimed
as independently runtime-baseline-proven here. No assertion or quarantine was
weakened. MR !685 remains Draft, and #326's status is unchanged.

Targeted replays use that same fixture/build/start lifecycle, with Cypress's
`--spec` selection; no CI definition is changed. Rebuild after source or
`NEXT_PUBLIC_*` environment changes, retain meaningful missing-API failures,
and tear down only processes the run started. Final-head replay results are
recorded in the MR and durable evidence. No production or Preview site was used.

Final production replay on the functional `ab43a8bf` tree passes **188/188** tests
across 17 specs: formatter and Preferences, directory, home, voter, hosting,
wallet-account/connection, all locales, CIP reader, the actual owner editor and
header. This is targeted verification, not a claim that the broad inventory is
green. The final production build passes; the last code changes are covered by
1,847 frontend unit tests. All code is pushed in Draft !685; no issue-status,
merge, deployment or remote CI action is taken.

One feature time entry, #326 timelog **1344**, records **145m** on 29 November:
development 50m (grounding 10m, formatter foundation 8m, screen adoption 14m,
verification/review 12m, handoff 6m), prospective human review 90m, and prospective
post-release preference smoke 5m. Shared deployment, idle waits and discarded
scaffolding are excluded. Do not duplicate this entry on a resumed run.

### Follow-up review corrections

The follow-up review found that proposal-card budgets and delegator voting power
still passed decimal strings through Number before the shared formatter. Preserve
raw decimal strings after availability validation; missing proposal budgets must
remain unavailable, while a known zero remains zero. Regression cases use
`45000000000.123456` to detect lost lovelace precision.

The proposal route's dataset date also bypassed shared presentation. It now uses
`DateValue`; the retained-call guard scans both `src/components` and `src/app`.
Timeline delegation timestamps use the existing `DelegationData.timestamp` type
without an unchecked cast. These corrections do not clear the broad browser
inventory blocker above. Final check and delivery status belong in the follow-up
review report, not the earlier implementation verification counts.
