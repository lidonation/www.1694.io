# WCAG 2.2 A and AA on public pages (#862)

Five failures found on 24 December 2026 are fixed in the shared components, so every page that uses them is covered.

## Rules

| WCAG rule               | Where it lives                              | Behaviour                                                                                                                                              |
| ----------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2.5.8 Target Size       | `ui/Link`                                   | A link is at least 24px high. Pass `inline` when it sits inside a sentence: it keeps the line height and is exempt.                                    |
| 2.5.3 Label in Name     | `CatalystSummaryStrip`                      | The name is the visible text, then the entity name and "opens in a new tab". No `aria-label`, so the two cannot drift apart.                           |
| 4.1.2 Name, Role, Value | `HomeLearning`                              | A card link holds no `<article>`: Chrome leaves an article out of the name of the link around it.                                                      |
| 1.4.10 Reflow           | `StableHandleSlot`, `UnverifiedNameDetails` | Beside the "Unverified" badge the handle box shrinks to 80px (`yields`), then takes its own line. Both move below the name when the row is too narrow. |
| 1.4.12 Text Spacing     | `globals.css` (`h1`), `ui/Button`           | A long word in a page heading breaks. A button label wraps only when its container has no room.                                                        |

## Decisions

- **The handle box stays reserved.** Its width never depends on whether a handle was found, so nothing moves when one arrives.
- **The badge and the handle box wrap together.** In one row they took the whole width at 320px and left the DRep name 0px wide, in every language.
- **The handle box stops shrinking at 80px.** Beside the longer German, Swahili and Vietnamese badges at 320px only 49 to 63px were left, which cut the handle down to a few characters. There the box takes its own line at full width.
- **Buttons still ask for one full line.** The label is `w-max max-w-full`, so tables and flexible rows reserve the same space as before and no label wraps where it used to fit.

## Checks

- `Accessibility/site.cy.ts` scans the entities page and a profile Timeline with its delegations open, turns on the axe `target-size` rule (axe leaves it off by default), applies WCAG text spacing at 320px in German and Swahili, and reads the Learn card names from Chrome's accessibility tree.
- `GetDReps/getDReps.cy.ts` checks an unverified DRep at 320px in English, German, Swahili and Vietnamese: no sideways scroll, a readable name, and a box at least 80px wide that holds still when its handle arrives.
- After release, repeat the axe scan of the 18 live pages and expect no violations.
