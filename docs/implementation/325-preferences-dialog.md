# Preferences dialog (#325)

Target: `release/2.0.0`. Started: 2026-11-29T08:42:06Z.

## Requirements and slices

- R1: One reusable entry in all account variants, signed-out wallet dropdown and mobile menu; no footer link or new route.
- R2: UI SDK Modal, 560px desktop / 16px phone gutters, trapped focus, Escape/Done and return focus; mobile actions stack.
- R3: Seven groups in spec order; radio chips with keyboard choice, check and heavier outline; language Select; localized examples.
- R4: Immediate store writes, one polite saved announcement per interaction, unchanged focus; header theme/language synchronization.
- R5: All-seven reset with Undo while open, including language navigation; retry storage failures with reason and lifetime.
- R6: Language stays on the same path/query/fragment; dialog reopens after locale-layout remount without storage/cookie UI flags.
- R7: Governance control always usable; availability-specific description; GovTool CTA independent of selection; do not change destinations.
- R8: Message catalogs, durable tests, responsive/theme/accessibility verification and documentation.

## Locked contracts

`PreferencesEntry({ mobile?: boolean })` is the reusable menu entry. Account entries
use UI SDK MenuItem without closing their parent; mobile entries use a button.
`PreferencesDialog({ governanceActionsAvailable?: boolean })` is mounted once in
the shared Header. Availability defaults to #324's shared
`externalConfig.internalPageAvailable` (off), the same signal
`governanceActionLinks` reads, so #424 turns on the page and the explanation
together. The availability input affects explanatory copy only, never saving or
visibility. Open GovTool uses #324's `externalUrl('govtoolHome')`, and the
explorer chip labels use the explorer names in `externalConfig`.

An ephemeral, memory-only dialog controller holds open state, reset Undo snapshot,
action announcement revision and opener. The reset snapshot also retains the
active URL locale separately from the saved language: Undo restores both without
losing an explicit-language URL that differed from the stored preference.
It survives a locale-layout remount but
not a reload; no UI state is put in preferences, requests, cookies or analytics.
On ordinary close, focus returns to the still-mounted opening row. After a locale
remount destroys that row, it returns to the corresponding header menu trigger.

Use #323's existing store/hook and option data unchanged. Reset removes the sparse
entry; Undo calls updatePreferences with the captured seven values. Reset/Undo
navigate to the resulting language without writing the language a second time.
The active URL locale, not a stale saved language, labels the language Select.

## Sources and decisions

Read #325 and its system references; #323, #324, #424 and dependency/design issue
context; current spec 04 section 15; #406 revision-1933 state handoff; current
AGENTS/CLAUDE, CONTRIBUTING, localization, account/menu and frontend CI guides.
Canonical Penpot page 13 read through get-page (2026-11-29): original, saved,
storage-refused, reset and GovTool-selected boards. Seven groups, chip height 36,
gap 8, desktop modal 560, privacy and status copy match those sources. The board's
unwrapped governance explanation is allowed to wrap to remain readable.

CLAUDE's `.claude/docs` constitution/spec/template and nested GitNexus skill files
are absent. Current tracked specs apply. GitNexus index created for this checkout;
Modal impact is CRITICAL (13 direct callers, 12 flows); change only an opt-in size.
WalletDropdown and SliderMenu impact LOW (2 and 1 direct callers respectively).
No new MUI, dependencies, server changes, footer link or link-building work.
English fallbacks go into all catalogs; translations/community approval are #336.
Question-window default: reopen after language navigation. Target is ticket-defined.

## Local verification and release boundary

Functional head `62286a849`; Node 26.13.1 / pnpm 12.21.0. Format, application and
Cypress types, build and 1,735 Vitest tests in 194 files pass. Lint has zero errors
and 133 existing warnings. The production icon check retains exactly 27 icons
(12,810 bytes, React external). Tests use six workers, with no more than eight
combined workers/browser jobs during concurrent verification.

Chrome 159 final-source checks: Preferences 12/12, header dropdowns 14/14, mobile
menu 9/9. Preferences covers 375/768/1280/1536 in both themes, radio arrows, Tab,
Escape, focus return, persistence/reload, reset/Undo, storage refusal and language
navigation. Direct rendered checks cover initial/saved/reset at six viewport/theme
combinations and no page errors. A phone is exactly 343px wide with 16px gutters;
desktop/tablet is 560px. A long dialog scrolls its body, retaining Done and Reset.
The decorative GovTool glyph is inverted only in the dark theme.

The earlier-build full browser attempt completed 31 specs (381 passing and 20
failing tests), then stalled in desktop `WalletConnection/sessionEnded.cy.ts` after
the phone case passed. It was stopped after 21m30s including build. Fifteen of
those failures were older Header/Preferences behavior or assertions subsequently
fixed and verified on final source. Remaining recorded failures: missing
`governance-participation` interception in two Accessibility loading cases;
`metadata/limits` interception and leave-dialog cleanup in account-menu;
`data-profile-loading` in system pages; and the old selected-profile-tab color in
Theme. Theme's final-source focused run still reproduces that color assertion.
Baseline parity of the unrelated failures was not re-proven here. No final full
browser pass, screen-reader acceptance or independent pixel parity is claimed.

Inline review uses OCR 1.13.13 project rules and includes excluded test files.
Keyboard activation uses MenuItem `onSelect`, not a click-only DOM handler.
Reset Undo restores the explicit URL locale as well as all stored values.
Undo remains available through later changes until used or the dialog closes.
After `release/2.0.0` gained #324, the branch merged it and moved the GovTool
CTA, availability default and explorer labels onto #324's builder and config.
The unrelated full-browser failures above are release-wide, not Preferences
blockers. No merge, deployment or manual CI action.
Remote CI is not checked. Release maintainers retain `app-preview`, `production`
and a post-deployment preference smoke check.
