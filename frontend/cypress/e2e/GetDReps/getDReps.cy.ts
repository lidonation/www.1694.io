describe('DRep directory public navigation', () => {
  for (const locale of ['en', 'de']) {
    it(`renders fetched rows and locale-safe navigation in ${locale}`, () => {
      cy.intercept('GET', '**/dreps?*', { fixture: 'drepresexample.json' });
      cy.visit(`/${locale}/dreps/list`);
      cy.get('#directory-result-count')
        .should('have.attr', 'aria-live', 'polite')
        .and('have.attr', 'aria-atomic', 'true');
      cy.get('[data-testid^="drep-id-"]')
        .filter(':visible')
        .should('have.length.greaterThan', 0);
      cy.get('header nav a[aria-current="page"]').should(
        'have.attr',
        'href',
        `/${locale}/dreps/list`,
      );
    });
  }
});
const recoveryResults = () =>
  cy.get('main [data-directory-slot="directory-results"]').filter(':visible');
it('intercepted empty and 500 responses remain distinct and preserve the query', () => {
  cy.intercept('GET', '**/dreps?*', {
    statusCode: 500,
    body: { error: 'unavailable' },
  }).as('initialFailure');
  cy.visit('/en/dreps/list?s=directory-state-error');
  recoveryResults()
    .contains('We could not load the DReps')
    .should('be.visible');
  recoveryResults()
    .contains('button', 'Try again', { timeout: 15000 })
    .should('not.be.disabled');
  cy.intercept('GET', '**/dreps?*', {
    statusCode: 500,
    body: { error: 'unavailable' },
  }).as('failedList');
  recoveryResults()
    .contains('button', 'Try again')
    .should('not.be.disabled')
    .click();
  cy.wait('@failedList');
  recoveryResults().contains('No DReps match').should('not.exist');
  recoveryResults()
    .contains('button', 'Try again', { timeout: 15000 })
    .should('not.be.disabled');
  cy.intercept('GET', '**/dreps?*', {
    body: { data: [], totalItems: 0, currentPage: 1, totalPages: 0 },
  }).as('emptyList');
  recoveryResults().contains('button', 'Try again').click();
  cy.wait('@emptyList');
  recoveryResults().contains('h3', 'No DReps match').should('be.visible');
  cy.location('search').should('contain', 's=directory-state-error');
});

export {};
