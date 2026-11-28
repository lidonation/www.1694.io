# Site preferences contract

Refs [#323](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/323).
Started at 2026-11-28T20:27:32Z. Target: `release/2.0.0`.

## Requirements

- R1: Seven validated preferences, centralized choices/defaults, one sparse `1694.preferences` entry (`v: 1`); malformed/unknown/future data falls back safely.
- R2: Immediate shared in-tab updates and writes; failed reads/writes/removals retain tab choices, report `not saved`, support retry and survive remounts.
- R3: Same-origin local-storage events synchronize all fields, including removal/clear; stale events cannot overwrite newer storage.
- R4: Reset all seven defaults and remove the entry; retry a failed removal.
- R5: Thin shared theme hook, same first-paint entry/script, system changes, SSR defaults and hydration without mismatch.
- R6: Header language writes the store; explicit locale URL wins; bare URLs select stored/browser/English in the browser with no cookie.
- R7: No account coupling, filters, navigation state, request/header/session/analytics transmission; sign-out leaves preferences intact.

## Public API

`lib/preferences/types.ts` locks field names and allowed values. `usePreferences`
returns `{ preferences, resolvedTheme, status, setPreference, updatePreferences,
reset, retry }`. Updates are validated at runtime too. `updatePreferences` accepts
partial values so a later dialog can restore an Undo snapshot without inventing
another store. `useTheme` retains its existing `theme`, `resolvedTheme`, `isSaved`,
`setTheme`, `retry` interface. Store functions are usable outside React.

Language defaults to the browser's supported base language (otherwise English);
SSR always uses English. Sparse persistence means a choice equal to the browser
default is omitted, not pinned against future changes of browser language.

The existing #251 proxy serves a noncached bare-address HTML document whose inline
script redirects in the browser before loading the localized application. Explicit
locale paths are never overridden. Language updates from other tabs change stored
preference state, not the explicit URL. Language controls navigate deliberately
through `useShellLanguage`; both header and dialog must display the active
next-intl locale, not mistake the saved bare-address choice for the current
route language. A stored language can legitimately differ from an explicit URL.

## Scope and provenance

Current merged spec `docs/specs/ui-ux/04-wallet-and-ownership.md` section 15,
`AGENTS.md`, `CLAUDE.md`, frontend README, contribution guide, localization and
header contracts, stack decisions and CI contracts apply. `.claude/docs` and its
referenced constitution/spec templates are absent; merged `docs/specs` is the
available specification. Theme #248 and localization #251 are already merged;
neither requires a legacy-key/cookie migration. No new UI is designed here.
Dialog/Undo presentation belongs to #325, links to #324, formatters to #326,
old filter/last-tab cleanup to #291/#304. No backend changes or infrastructure.

## Shared save warning

The theme adapter's `isSaved` now describes the shared entry. Header and mobile
warning copy therefore names preferences, not just Theme: a language-only failure
otherwise falsely said that Theme could not be saved. The existing polite status
and retry stay in place. The new message uses the English source fallback in all
six catalogs, with translation/community review in #336.
