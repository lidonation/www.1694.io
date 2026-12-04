# Pulse build acceptance (#553)

Target: `release/2.0.0`. Verification only: no deployment, transactions, published notes or production implementation changes.

## Requirements and evidence boundaries

| ID | Contract | Evidence required |
| --- | --- | --- |
| R1 | Real arrival at top within about a minute; holding preserves reader; Pause stops automatic reads; network failure exposes Refresh | Deterministic browser regressions plus separately timed Preview event |
| R2 | Twenty pages down and back, shared position across windows/browsers, absent event, position in script-free server HTML | Browser regressions, live shared-position HTML and independent browser |
| R3 | Three whole-epoch counts including current, unfiltered and each filter | Exhausted real API epoch traversal compared with headings; no loaded-page sum substituted |
| R4 | Current Preview figures match db-sync, remain unfiltered, update/reset and stay visible | Independent db-sync snapshot, arrival/boundary timing and browser geometry |
| R5 | macOS/iOS Safari sticky push-off, stable prepend and reachable floating control | Safari itself on both devices, not WebKit emulation |
| R6 | NVDA/Firefox and VoiceOver/Safari macOS/iOS, named feeds/absolute positions, one count announcement, Pause before feed, skip/footer | Actual assistive technology; DOM/axe checks are preliminary only |
| R7 | 200% zoom, raised text spacing, no obscured focused link | Real zoom and keyboard checks; narrow viewport is not a zoom substitute |
| R8 | Four reference widths, both themes, Penpot comparisons with classified differences | Captures compared with exact boards; no parity inferred from reflow |
| R9 | Vote, note and delegation consistent across Home, Timeline and Pulse | Three live entry kinds side by side |
| R10 | Twenty-page mounted content and mid-range-phone smoothness | Measured DOM/content bounds plus real-device performance observation |

## Slices

1. Retained Cypress acceptance in `cypress/e2e/Pulse`: extend, do not duplicate, the existing Pulse harness; exercise whole-page axe in default/filtered/empty/failure states, twenty-page return and named feeds. Keep fixture and live evidence visibly distinct.
2. Read-only Preview/mainnet probes and an evidence ledger with exact timestamps, network, checks, limitations and defect references/drafts.
3. Full affected-package checks, whole-diff adversarial review and Draft MR handoff. Remain Draft while required live/native evidence is absent.

## Sources and decisions

Read #553 and its notes, #273/#451/#549/#550/#552/#555 and their available notes, root AGENTS/CLAUDE/README, frontend README, release stack decisions, spec 12, activity/Pulse contracts and existing Cypress/fixture/keyboard patterns. Root `.claude/docs/project-constitution.md`, `.claude/docs/specs` and `.spec` are absent in the fresh checkout; current committed specs apply instead. No package-local AGENTS/CLAUDE was found. Adjacent workspace contains only this run's checkout/notes, not external project guidance.

The five-minute question window used documented `preview.1694.io` and `www.1694.io` by default; no Safari/Windows/iOS or db-sync access is assumed. The GitLab environment Preview URL is malformed and production URL unset, so public project domains are used. Build regressions run against a disposable loopback fixture; no test control request may target a real API. Never mark manual/native/live checks passed from fixtures.

Manual CI jobs remain `app-preview`, `production`, and optional `weblate_screenshots`, untouched. Remote CI is not watched or triggered manually.
