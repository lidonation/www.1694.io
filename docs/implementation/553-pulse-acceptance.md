# Pulse build acceptance (#553)

## Result

**Not accepted.** This is a verification-only change from `release/2.0.0` at `3210f3f5`. No application behavior, deployment, transaction, note publication or real data was changed. The MR remains Draft and #553 remains open with its existing status/labels.

## Commands

From `frontend`, install with `pnpm install --frozen-lockfile`.

```sh
pnpm test:pulse-acceptance
CHROME_BIN=/path/to/chrome pnpm test:pulse-browser
PULSE_BASE_URL=https://preview.1694.io \
PULSE_API_URL=https://preview-api.1694.io \
PULSE_NETWORK=preview pnpm test:pulse-live
```

`test:pulse-browser` needs `CHROME_BIN` for its native keyboard journey; the acceptance and live commands do not. The first command runs the new **11 fixture journeys** through the existing disposable Pulse API and script-stripped SSR harness. It is not live acceptance. The ordinary CI inventory discovers `cypress/e2e/Pulse/acceptance.cy.ts`; fixture-control writes require a loopback HTTP host before any POST. The live suite has a separate opt-in config, no fixture controls or shared stubs, no retries, and blocks non-read browser requests to the configured API. Explicit site/API/network settings are required. No test is skipped or quarantined.

The live command **currently exits 2**: two checks pass (whole-page automated WCAG scan and four-width/two-theme overflow/captures), two fail (epoch identity and visible no-script server position). These are acceptance failures, not green implementation checks. A local fixture suite does not excuse either failure.

For an approved mainnet-mode local build, provide its loopback `PULSE_BASE_URL`, its actual mainnet `PULSE_API_URL`, and `PULSE_NETWORK=mainnet`. Do not deploy or change network configuration as part of this verification ticket.

## Evidence ledger, 4 December 2026 UTC

| Check | Observation | Verdict |
| --- | --- | --- |
| Public Preview | `/en/cardano-governance-pulse` returns 200, hydrates and reads `preview-api.1694.io` | Reachable |
| Public mainnet | `1694.io` redirects to `www.1694.io`; Pulse route returns 404 | Blocked: no deployed mainnet Pulse; public `api.1694.io/misc/activity/figures` also returns 404, so a real-API local mainnet build cannot exercise the figures contract |
| Epoch identity, 11:30 onward | API latest parameters and activity `chainEpoch` = **1501**; figures = **671**, feed headings use five-day ranges | Fail; candidate D1 |
| Script-disabled position, 11:40 and 11:59 | Chromium and Firefox show only `Loading page…`; correct entry exists under a hidden streaming container | Fail; candidate D2 |
| Pause, 12:03:32 to 12:04:21 | Foreground Chromium first polls at 12:03:47. After Pause, head reads at 12:04:02 and 12:04:17; no insertion claim is inferred from this measurement | Fail: reads continue; candidate D3 |
| Twenty older load actions, 11:58:52 | 528 descriptors, 145 mounted entry bodies, 383 released bodies, 8,627 DOM nodes; observer also loaded an extra page | Pass for observed paging/content bound only |
| Return through released content | First entry `vote:2348` remounts on return to top | Pass in Chromium; not a phone smoothness measurement |
| Desktop figures after traversal | At 1280x900, figures rectangle y=86..559.9 | Visible in this measured state |
| Shared position, 11:59 | `vote:1179` opens and receives focus in a new Chromium window and Firefox 159; Chromium 158 | Pass for this real address, not every cursor or an epoch boundary |
| Recent-epoch API self-consistency | Epochs **671/664/661** traverse to **3/2/6** entries and match response summaries | Partial: these are not the current chain epoch; not an independent DB count |
| Filter probes | Votes 3/2/6; information 1/1/0; treasury 1/1/2; parameter change 1/0/0; no confidence 0/0/4. Other types, notes and delegations have zero matching rows in these epochs. One DRep 3/2/0; one action 1/0/0 | Nonzero response summaries agree. Empty epochs have no summary: no zero heading equality claim |
| Preview whole-page axe | Default live state, WCAG 2/2.1/2.2 A/AA tags, no violations | Automated pass only |
| Reference widths/themes | Live captures at 375/768/1280/1536 x 900, light/dark, no horizontal overflow | Pass for overflow; Penpot visual classification not completed |
| Native devices | Desktop connection found Safari, but opening it through the API returned `no_window`; no app object/window was available to drive. No iOS Safari or Windows/NVDA session supplied | Not run; no Safari/VoiceOver/NVDA claim |

Counts method: GET `misc/activity?limit=100&groupSmallDelegations=true` for each filter scope, follow `nextCursor` until the last target epoch is fully crossed or the record ends, reject repeated `(kind,id)` pairs, count each delegation group once, and compare each nonzero target count with its response epoch summary. This snapshot completed the target traversal in one page for each of 13 scopes: unfiltered, three categories, seven action types, one DRep and one action. It checks the API against its own pagination, not against db-sync and not against all UI filter combinations.

The foreground pause measurement uses an independent Chromium page with all non-GET/HEAD/OPTIONS requests blocked. The preliminary Cypress polling probe saw no baseline head request, so it was discarded as an invalid control, not reported as a successful Pause test. The retained Cypress live suite does not pretend that a background iframe proves timed polling.

## Traceability and remaining gates

See the [locked requirements](../specs/553-pulse-acceptance.md). Every result below is deliberately narrower than final ticket acceptance.

| Requirement | Retained verification | Outstanding acceptance |
| --- | --- | --- |
| R1 | New fixture pause insertion/paging and outage recovery; existing held-arrival journeys; D3 live observation | Pause reads fail. No independently recorded arrival or minute latency measured |
| R2 | New twenty-page return and named feeds; existing prepend/focus/SSR fixture checks; live new-window and Firefox position | No-script position fails. Genuine removed-record address not supplied |
| R3 | Thirteen live filter-scope traversals and recent-epoch response summaries | Current chain epoch mismatch; whole-epoch UI count checks for every filter not complete |
| R4 | Existing figures/browser regressions and measured sticky rectangle | No independent db-sync snapshot; no real arrival/boundary observed; D1 blocks current figures |
| R5 | No surrogate result claimed | Actual macOS and iOS Safari still required |
| R6 | Named feeds/known top ordinal test, eight whole-page fixture axe scans, live default axe | NVDA/Firefox and VoiceOver/Safari macOS/iOS, actual announcements and absolute anchored ordinals still require validation |
| R7 | Existing responsive/reflow regressions only | Actual 200% zoom, raised spacing and unobscured native keyboard focus not completed |
| R8 | Eight live reference captures | Exact Penpot side-by-side difference classification still required; no design changes approved |
| R9 | Shared component implementation unchanged | Live vote/note/delegation side-by-side on Home, Timeline and Pulse not completed; recent live epochs lack note/delegation examples |
| R10 | Deterministic mounted-content limit and measured live DOM counts | Physical mid-range phone smoothness not measured |

No spec or board is changed to bless a defect. Three code-grounded defect drafts identify their exact source boards and await filing approval; no separate issues, labels, links, comments or assignments were created without that approval. The existing partial-epoch ordinal limitation in #451 is not filed again from an unverified assumption; the copied live address did expose an ordinal and still needs independent validation.

## Local verification and review

- Frozen install: pass, Node 24.22.1 / pnpm 12.21.0. No dependency or lockfile change. Node 24 is below the `>=26.13.1 <27` engine range: these local results are not Node 26 evidence; CI runs Node 26.13.1.
- Frontend full Vitest: **3,958 tests / 415 files pass**, six workers.
- Frontend production build, format, lint and both TypeScript projects: pass. Full lint retains **72 existing warnings**, zero errors; changed files have zero warnings/errors.
- New fixture acceptance: **11/11 pass**, including eight whole-page axe states/themes, release/return, paused insertion/paging and outage recovery. Timer tests settle responses and a render frame before assertions. The pause test does not require the unwanted background reads to remain.
- Existing Pulse, filter and delegation browser specs: **22/22 pass**, including native Enter/Space. The enclosing execute transport hit its 300-second timeout, but its owned child completed: the captured Cypress summary lists all three specs green and the driver printed its success marker. No assertion, retry or test was disabled.
- Live Cypress: **2/4 pass, 2/4 fail**, intentionally retained without skips; separate opt-in acceptance, not automatic CI. See D1/D2.
- Backend/queue checks were not rerun: no source, fixtures, SQL, schema or dependency changes in those packages.
- No test fuzzing added: this diff has no parser, state-machine or money logic; existing suites cover those contracts.
- GitNexus connector is not this isolated checkout (it returned zero changes despite new files); it is not used as local evidence. No existing application function/class/method was edited. Whole local diff/file inventory is the review boundary.
- Remote CI: **not checked**. No pipeline, manual deploy, retry or approval triggered. Human release jobs remain `app-preview`, `production`, and optional `weblate_screenshots`, untouched and shared with the release.
