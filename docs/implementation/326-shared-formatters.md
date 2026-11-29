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
