# Phase 8 accessibility verification checkpoint (#465)

**Verification evidence delivered; no release-acceptance pass.** This run records one blocked check and two failures with unrun subcases. The remaining manual verification is tracked in [#473](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/473), and the defects remain in [#471](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/471) and [#472](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/472). This MR does not change the application or deploy Preview.

- [Work item #465](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/465)
- [Recorder export](../verification/465-preview/1694-465-evidence.json) (`1694-337-evidence/1`)
- [Package checker](../verification/465-preview/check.py): `python3 docs/verification/465-preview/check.py`
- [Browser measurements and vote-count working](../verification/465-preview/desktop-observations.json)
- [Reduced-motion interactions and Koios delegation sample](../verification/465-preview/supplemental-observations.json)

## Build and method

Tested `https://preview.1694.io/en` on December 1, 2026. GitLab Preview deployment [15468](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/deployments/15468), [job 259889](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/jobs/259889), [pipeline 39944](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/pipelines/39944) reported `a50227777a6b31453836a8575f53cfb94caac3ff` before and after the run. The site does not independently attest its served SHA. This is the **deployment-reported** Preview build, not the checkout SHA and not proof of individual image digests. All five application prerequisites (#330–#334) are ancestors of that commit. No mainnet checks were run.

Desktop rendering used Firefox 161.0 (Gecko build `20261118180411`, geckodriver 0.36.0, isolated headless desktop session) on macOS 27.2.1 (`26B131`). Browser-native full/text zoom was set with Firefox `ZoomManager`, not CSS zoom or device emulation. The actual Timeline, Votes, public voter Impact and signed-out Preferences surfaces were loaded on Preview. Safari 27.2 was separately opened on the same Mac and its native accessibility tree inspected by hand; that inspection is not retained in this package. Safari's native accessibility tree is not a record of VoiceOver speech.

The original recorder was filled in Chromium, exported via **Build evidence JSON**, and checked against its matrix: exactly 64 unique result cells, with only the three #465 Preview cells changed. Every other cell is marked `Outside #465 scope; untouched recorder default, not evidence.` so it cannot stand in for another ticket's result when exports are combined. `check.py` re-validates the cells, the single build SHA across files, the vote and anchor counts, the Preferences clip, and every screenshot and relative link. No package tests or app build were run because this is an evidence-only diff.

| Cell | Result | What remains |
| --- | --- | --- |
| A11Y-1: screen reader | Blocked | Verified speech/caption transcript in macOS Safari, iOS Safari and Windows NVDA; reachable owner dialogs and data-rich Impact fixture. |
| A11Y-4: zoom, text size, motion | Fail | Preferences clipping (#472); owner rationale dialogs not run. Public reduced-motion interactions were sampled, not exhaustively tested. |
| TL-2: Timeline side column | Fail | Rationale count disagrees with the chain (#471), independent delegation/power count was not completed, and iOS Safari and screen-reader coverage remain open. |

## A11Y-1 — keyboard and DOM observations, not spoken words

VoiceOver 10 was started on macOS Safari, but no verifiable speech or caption transcript could be captured; it was turned off after the attempt. The paired iPhone was unavailable and there was no installed iOS simulator runtime. No usable Windows/NVDA session was available. No announcement or ordering below is claimed as something a screen reader spoke.

| Journey | Observed in Firefox or reason not run |
| --- | --- |
| Timeline pressed chips | Space changed **Delegations** from `aria-pressed=true` to `false`; focus stayed on the button. |
| Load older activity | No manual **Load older activity** control surfaced in the observed state. No claim about focus or announcements for automatic paging. |
| Votes selects and pager | Enter opened each of the three selects. Down Arrow reached **Yes**, **Hard fork** and **Voting open** respectively; Escape restored focus to each trigger. Enter on **Next** changed the URL to `?page=2`; focus stayed on **Next**. Announcements were not verified. |
| Copy | Enter on **Copy stake address** kept focus on the button; the status element changed to **Stake address copied.** This is not evidence that **Copied** was spoken. |
| Tally sentence | The sampled rows rendered **Tally unavailable**, with thresholds where available. No populated numeric tally sentence was exercised with a screen reader. |
| Rationale dialogs | No eligible owner dialog was exercised. The wallet checkpoint is incomplete (#464); this run did not sign in or submit transactions. The public linked vote with a confirmed anchor resolved to page 8 but said **No rationale published** (#471). No claim about trapping or return of focus. |
| Preferences chips and save | Right Arrow changed focus and selection from **Cardanoscan** to **Cexplorer**; one `role=status` node contained **Saved on this device**. Escape returned focus to the Preferences menu item. No speech count was verified. |
| Votes and Impact statuses | DOM showed **43 governance actions · Freshness is unknown · Voting record unavailable** on Votes and **0 governance actions** on public Impact; no Impact DRep filter was present in the observed state. Filter count and once-only speech not run. |

## A11Y-4 — Firefox reflow captures

Dark theme, 1440×900 outer window. Full 200% yielded 720×408 CSS px and full 400% yielded 360×204 CSS px; 200% text-only kept the 1440×815 CSS px layout width. The visual and geometric spot checks found no page-wide horizontal overflow in these samples. The Firefox reduced-motion preference made `prefers-reduced-motion: reduce` match on all four surfaces. A second run exercised Timeline disclosure and footer skip, all three Votes selects, public Impact Copy, and Preferences arrow selection and Escape. These actions worked, and no animation-start or transition-start events fired in the sampled content and popup scopes. This is not a complete motion audit, and it did not include the rationale dialogs.

| Surface | 200% | 400% | Text-only 200% | Reduced motion |
| --- | --- | --- | --- | --- |
| Timeline | [200%](../verification/465-preview/screenshots/timeline-zoom-200.webp) | [400%](../verification/465-preview/screenshots/timeline-zoom-400.webp) | [text](../verification/465-preview/screenshots/timeline-text-200.webp) | [motion](../verification/465-preview/screenshots/timeline-reduced.webp) |
| Votes | [200%](../verification/465-preview/screenshots/votes-zoom-200.webp) | [400%](../verification/465-preview/screenshots/votes-zoom-400.webp) | [text](../verification/465-preview/screenshots/votes-text-200.webp) | [motion](../verification/465-preview/screenshots/votes-reduced.webp) |
| Impact (public, empty record) | [200%](../verification/465-preview/screenshots/public-impact-zoom-200.webp) | [400%](../verification/465-preview/screenshots/public-impact-zoom-400.webp) | [text](../verification/465-preview/screenshots/public-impact-text-200.webp) | [motion](../verification/465-preview/screenshots/public-impact-reduced.webp) |
| Preferences | [200%](../verification/465-preview/screenshots/preferences-zoom-200.webp) | [400%](../verification/465-preview/screenshots/preferences-zoom-400.webp) | [text](../verification/465-preview/screenshots/preferences-text-200.webp) | [motion](../verification/465-preview/screenshots/preferences-reduced.webp) |
| Rationale dialogs | Blocked | Blocked | Blocked | Blocked |

At 400%, Tab advanced through Preferences, but the settings area was only **12 CSS px** tall. When Cardanoscan had focus, its 36 px control spanned y=53–89 while the scroller showed only y=65–77. Close, Done and Reset still showed; seeing those actions did not make the settings usable. [Focused capture](../verification/465-preview/screenshots/preferences-zoom-400-keyboard.webp) · [Follow-up #472](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/472).

## TL-2 — desktop Firefox and hand count

[Spannercode Timeline](https://preview.1694.io/en/dreps/drep1y23y32wq2047y59509qyvjutk7dmqdgv09kkvegrh8r6elczx5rwf/timeline), Firefox 1440×600 outer window (1440×527 CSS px inside). **Reading this timeline** started collapsed, Enter expanded it and Space collapsed it again without moving focus. The 862 px column could not fit all at once. At the top, it started at y=459. At scroll y=1500 and 1750 its bottom stayed at y=503 (24 px above the viewport bottom), allowing upper content to be reached by scrolling back. At **Skip to footer**, footer focus landed and the aside ended at y=48, above the footer at y=80. [Expanded](../verification/465-preview/screenshots/timeline-600-expanded.webp) · [Sticky](../verification/465-preview/screenshots/timeline-600-sticky.webp) · [Footer](../verification/465-preview/screenshots/timeline-600-footer.webp). On desktop Safari, a hand inspection (not retained) found the two side-column sections exposed in the native tree; Safari on iOS and screen-reader use of the disclosure remain unrun.

The site, [Preview Koios](https://preview.koios.rest/api/v1/drep_votes?_drep_id=drep1y23y32wq2047y59509qyvjutk7dmqdgv09kkvegrh8r6elczx5rwf) and [Preview GovTool](https://preview.gov.tools/api/drep/getVotes/drep1y23y32wq2047y59509qyvjutk7dmqdgv09kkvegrh8r6elczx5rwf) contained the same 43 unique `(action ID, vote transaction, choice)` tuples. Counting by choice gives 38 Yes, 5 No and 0 Abstain, matching the UI. No returned votes fell in the six displayed epochs 1493–1498. Koios and GovTool found **1** vote with a URL and hash, both for `376d72fc6eaf1856f9750985299c67f6831adbb72e0022a1ac7851ab577f8f66`; the site listed **0 of 43** and exposed no rationale on that vote. That is a confirmed mismatch, not an assertion about retrieval of the anchored file. The site's figures coverage was `unknown`. [Follow-up #471](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/471).

Koios returned seven current Spannercode delegators. Their account histories included 30 updates, ten DRep delegation updates and no updates during epochs 1493–1498. This supports the absence of recent changes for those current accounts only. It cannot establish how many former delegators left the DRep, and the aggregate stake history does not measure stake moved by join/leave certificates. The site's 0 joined, 0 left and ₳0.00 net remain unreconciled as a full hand count.

## Remaining work and release handoff

[#473](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/473) owns the real VoiceOver/NVDA transcripts, iOS Safari, signed-in rationale/zoom, populated Impact and complete delegation hand count, plus retests after #471 and #472. Use a supported, eligible owner session; do not manufacture one. Carry all three recorded outcomes to #337. Merging this evidence does not approve a release, close the follow-ups, or change any failed or blocked check into a pass.
