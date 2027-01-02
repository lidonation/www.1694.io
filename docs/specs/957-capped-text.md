# Capped rationales and "What it asks for" (#957)

On a governance action page the rationales and the published text are capped at a set height, so a reader can scroll past them. A button below the faded edge opens the rest.

## Requirements

- **R1** One component, `frontend/src/components/ui/CappedContent.tsx`, caps both. It starts collapsed, fades the last lines into the card and has a button below the fade. Content that fits, or is taller by less than the button saves, has no fade and no button.
- **R2** Opening uses the site's liquid growth and its tokens. The page is a `[data-grow]` region too: it follows a region inside it and does not ease on its own at the same time.
- **R3** Closing lands at once. When the top of the box is off screen, `liquidScrollTo()` brings the reader back to it.
- **R4** "Expand all" and "Read full rationale" also open the list. Changing page keeps it open. The count, "Expand all" and the tabs stay above the cap, and the pages below it.
- **R5** Only the published text of "What it asks for" is capped. The warnings, "Shown as published" and the file link stay visible. The "could not be loaded" state is not capped.
- **R6** The button is a ui-sdk button with its expanded state. The full text is always in the page. Keyboard focus in the cut part opens the box, and so does anything else that scrolls to it, such as find in page, or a link to a text that the browser follows before the page is interactive.
- **R7** With reduced motion it opens at once. Print, and a browser without JavaScript, show everything. The fade works in light and dark and does not block clicks.
- **R8** "Show less" is reused, and the new button text is in all six languages.

The Votes tab and the Ekklesia proposal page are not part of this.

## Choices

- **Heights** are 32rem for the list and 24rem for the text, as the ticket suggests. They are in rem, so a larger text size shows the same number of lines.
- **Slack** is 6rem. Below that, the fade and the button would take about as much room as they save.
- **Button rather than Collapsible.** The ui-sdk collapsible hides its closed panel, and R6 needs the text in the page.
- **"Collapse all"** closes the rationales and leaves the list open, because the reader did not ask to close the list.

## Test cases

| Requirement | Test |
| --- | --- |
| R1, R3, R6 | `frontend/src/tests/components/ui/CappedContent.test.tsx` |
| R2 | `frontend/src/tests/lib/liquidGrowth.test.ts` |
| R4 | `frontend/src/tests/components/WhoVotedCard.test.tsx` |
| R5 | `frontend/src/tests/components/GovernanceActionFullText.test.tsx` |
| R2, R3, R6, R7 in a browser, at 390 and 1440 px | `frontend/cypress/e2e/GovernanceActions/action.cy.ts` |
| R8 | `frontend/src/tests/i18n` |
