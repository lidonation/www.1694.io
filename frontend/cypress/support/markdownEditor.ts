/**
 * The formatted view of a Markdown field, once it has loaded. A dev server
 * compiles its code on the first request, which can take several seconds.
 */
export function formattedView(within = 'body') {
  return cy
    .get(`${within} [data-editor-text][contenteditable=true]`, {
      timeout: 30000,
    })
    .first();
}

/** The same field's Markdown, in a plain text box that takes exact text. */
export function markdownView(within = 'body') {
  formattedView(within).should('be.visible');
  cy.get(within).contains('button', 'Edit as Markdown').click();
  return cy.get(`${within} textarea[data-editor-text]`).first();
}
