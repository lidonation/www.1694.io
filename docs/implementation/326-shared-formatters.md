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
