import { recordHydrationReports } from '../../support/hydrationReports';

// Both routes are rendered per request, where the head script mismatch showed (#763).
for (const path of [
  '/en/dreps/workflow/notes/new',
  '/en/cardano-governance-proposals/20',
]) {
  it(`hydrates ${path} and keeps the served public settings`, () => {
    let reports: string[] = [];
    cy.intercept('GET', '**/auth/oauth/providers*', []);
    cy.intercept('GET', '**/actions-proposals/**', {
      statusCode: 503,
      body: {},
    });
    // When the proposal is served with its proposer, the page also reads their Catalyst totals.
    cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
      statusCode: 503,
      body: {},
    });
    cy.request(path).then(({ body }) => {
      const served = new DOMParser()
        .parseFromString(body, 'text/html')
        .querySelectorAll('script#public-env');
      expect(served, 'served scripts').to.have.length(1);
      cy.wrap(served[0].textContent, { log: false }).as('served');
    });
    cy.visit(path, {
      onBeforeLoad(win) {
        reports = recordHydrationReports(win);
      },
    });
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get<string>('@served').then((served) => {
      cy.get('head script#public-env')
        .should('have.length', 1)
        .and('have.text', served);
    });
    cy.window()
      .its('__1694_PUBLIC_ENV__.apiBase')
      .should('equal', Cypress.expose('backendUrl'));
    cy.then(() => expect(reports, 'React hydration reports').to.deep.equal([]));
  });
}
