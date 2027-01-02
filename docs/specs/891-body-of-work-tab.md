# The Body of work tab (#891)

`/cardano-treasury-funded-entities/<slug>/body-of-work` shows what an entity was funded for, the code and apps linked to it, and a year of activity. It reads [`GET /entities/:slug/body-of-work`](890-body-of-work-api.md) in the browser. Every entity has the tab, between Profile and Record, and search engines may index it.

## Requirements

- **R1** The tab is public, has its own title and address, and a retired address moves to the same tab.
- **R2** Used on Cardano: transactions in 30 and 365 days, rank, trend and linked awards for each app. An entity without an app gets a note.
- **R3** One card for each funding source, with its own total. Choosing a card filters the table. Nothing is added across sources.
- **R4** One table: work, funding, last 12 months, commits. A row is a repository with its awards, an award without work, or a repository without funding.
- **R5** The table is filtered by those three kinds, and ordered by funded first (default), most commits or latest commit. The counts on the filters match the rows.
- **R6** A slider reads out any one week.
- **R7** A row shows two awards and keeps the rest behind "more awards".
- **R8** Each source is listed with the date it was read. One that is missing or out of date is named, and the rest is still shown.
- **R9** The words say what a figure means: a suggested link waits for a check, a shared repository counts every contributor, "No commits on the main branch in 12 months", "Amount not published".
- **R10** Unfunded requests stay on the Profile tab.
- **R11** An entity with nothing on record gets a plain note.
- **R12** People who manage the entity get a way to suggest work.
- **R13** Below 900 px a row is a stacked block. On phones, five rows show before "Show all". The page never scrolls sideways.
- **R14** It works by keyboard and in a screen reader, and activity is also given as text.
- **R15** All six languages.
- **R16** A line under the activity strip shows contributors, forks and "Used by", whose button opens the list of projects ([#955](955-repository-reach.md)).

## Choices

- **Every repository is listed**, also one without funding or commits. Leaving quiet ones out would make an entity look busier than it is. The table shows 15 rows before "Show all", and five on a phone.
- **Weeks line up by date.** The table's year is the newest one that any repository was read for. A repository that was read earlier has no cells for the weeks since, and they read "not read yet", never "no commits". Its own commit total still covers its own 52 weeks.
- **The week's total leaves out shared repositories**, as the API's yearly total does. A week that none of the entity's own repositories was read for says "not read yet" there too.
- **A link to a whole organisation** says so on each repository. It is not repeated under "Also linked to".
- **A chosen source that a later read cannot reach** stops filtering, because its card is no longer a button.
- **A chosen source** comes first in a row that has awards from several, so it is never hidden behind "more awards". The other awards of that row stay.
- **An award that is only linked to an app** is in the app's card, not in the table. When a source has no other award, the table says where to look.
- **An entity that is a funding group** has its awards on the group page, so its rows say that instead of "No funding linked", and the filter by funding is left out.
- **The figures of #955** are one line under the strip, and not a column: agreed on 1 January 2027. An app's use on Cardano stays at the top of the tab.
- **Suggest work** opens its own form ([#892](892-suggest-work.md)).
- **One set of table markup** serves both layouts, so an opened list stays open when the window is resized. `display: block` makes some browsers forget that a table is one, so its parts name their roles.

## Test cases

| Requirement | Test |
| --- | --- |
| R1 | `entityRoutes.test.ts`, `entityPages.test.ts`, `entityRouteResponse.test.ts`, `proxy.test.ts`, `publicResponses.cy.ts` |
| R2–R12, R14, R16 | `EntityBodyOfWork.test.tsx` |
| R4–R6 (order, weeks, sources) | `src/tests/lib/entityBodyOfWork.test.ts` |
| R13, R14, R16 | `EntityBodyOfWork.test.tsx`, `cypress/e2e/Entities/bodyOfWork.cy.ts` |
| R15 | `src/tests/i18n` |
