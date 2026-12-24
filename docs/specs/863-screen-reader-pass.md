# Screen reader pass (#863)

Status: **the screen reader journeys have not been run.** This page is the test sheet and the record for them. The rows marked "Pass" below were checked by machine and are no substitute for listening.

The WCAG 2.2 AA fixes to public pages are [#862](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/862). The shell pages come from [#271](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/271); their results go here too.

## Before you start

- Run it after #862 is on Preview, or its known failures will be reported again.
- Use Preview, a wallet with test ada and a test DRep. **Do not sign anything on Mainnet.**
- You need a Mac with Safari and VoiceOver, and a Windows machine with Firefox and NVDA.
- Turn the screen off or look away. On a Mac, VoiceOver's screen curtain is Control + Option + Shift + F11 (on some keyboards with Fn).
- Useful keys: VoiceOver on or off is Command + F5, and its rotor is Control + Option + U. NVDA lists headings, links and landmarks with NVDA + F7.

| | Tester | Date | Operating system | Browser | Screen reader |
| --- | --- | --- | --- | --- | --- |
| VoiceOver | | | | Safari | |
| NVDA | | | | Firefox | |

## The journeys

Do each one twice, once per screen reader. Write Pass or Fail. For a fail, write the exact words you heard and link its ticket.

| # | Do this | It passes when you hear | VoiceOver | NVDA |
| --- | --- | --- | --- | --- |
| 1 | On `/en/dreps/list`, search for a DRep by name, open the profile, then its Timeline | The number of results after the search, the DRep's name as the page heading, and each Timeline entry with its date | Not run | Not run |
| 2 | Connect a wallet, sign in and delegate to that DRep. Do it once and approve, once and decline | Waiting, confirmed and declined, each without moving to look for it | Not run | Not run |
| 3 | On `/en/voting-center`, choose Cast votes, pick a vote, write a rationale, review the ballot and sign it | The choice and whether it is selected, why a vote without a rationale cannot be added, the number of votes in the ballot, and the signing result | Not run | Not run |
| 4 | Write, publish, edit and delete a note | Each result, and what delete will remove before you confirm | Not run | Not run |
| 5 | Edit a DRep profile and cause a form error on purpose | The error, and which field it belongs to when you reach that field | Not run | Not run |
| 6 | Request an entity claim, up to the confirmation | Each step's heading, and the confirmation | Not run | Not run |
| 7 | On `/en/analytics/dreps`, change "Show as" to Tables and read one chart | The table's name, and the row and column with each number | Not run | Not run |

## The #271 pages

Move through landmarks and headings, open and close the header menus, and listen for loading and error messages.

| Page | VoiceOver | NVDA |
| --- | --- | --- |
| Header, footer and menus | Not run | Not run |
| Home, `/en` | Not run | Not run |
| About DReps, `/en/dreps` | Not run | Not run |
| CIP-1694, `/en/learn/cip-1694` | Not run | Not run |
| Not found, unknown DRep, loading and error pages | Not run | Not run |

## Failures

One ticket for each, linked to #863. Where a browser test could catch it, ask for one in the ticket.

| Journey or page | Screen reader | Words heard | WCAG rule | Ticket |
| --- | --- | --- | --- | --- |
| | | | | |

## Checks without a screen reader

Run on 24 December 2026 against a local production build of `795b93fe5`, with fixture data.

| Check | Result |
| --- | --- |
| Text at 200%, text only, Firefox 162.0.1 on Linux, 1280 px wide | **Pass.** 16 public pages and the signed-in DRep ballot: no sideways scrolling and no text cut off by its box |
| The same at 375 px wide | **Four pages scroll sideways**, listed below. Everything can still be reached by scrolling, so this is not recorded as a WCAG failure |
| Action titles cut to three lines, with WCAG text spacing, at 320 and 375 px | **Pass.** A 159-character title is cut in the list; its link opens a page that shows it in full. [WCAG accepts this](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html). The survey and notes lists had no title long enough to be cut |
| Wallet extension windows give focus back to the page | **Not run.** It needs a real wallet extension. Check it during journey 2 |

Text-only zoom was set with Firefox's `ui.textScaleFactor` at 200 and `browser.display.os-zoom-behavior` at 2. A 16 px sample measured 32 px while the page width stayed the same.

| Page at 375 px | Content width | Cause |
| --- | --- | --- |
| Home | 401 px | The "Open the Voting Center" button cannot wrap. Letting it wrap brought the page back to 375 px |
| Governance proposals | 400 px | The "Download CSV" button cannot wrap |
| DRep analytics | 539 px | The "Charts / Tables" switch and the "Retired" button run past the edge |
| Unknown DRep profile | 414 px | A small icon button sits past the edge |

## Automated scan of voting

`frontend/cypress/e2e/VotingCenter/` runs in the `ui-chrome-tests` job. It scans the signed-in DRep and pool journeys at every step with the same WCAG A and AA rules as the rest of the site: the queue, the vote choice, the rationale editor, the open ballot, the action page and the ballot dialog. The pool test covers the same steps without the rationale editor, and a resumed signing batch.

These two tests used to live in `cypress/dev`, which CI does not run, so nobody saw them break. DRep votes had started to need a rationale, and the pages had started to ask for the fee sponsorship first.
