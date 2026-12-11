const groupPath = '/en/cardano-mbos-groups/intersect';
const entityPath = '/en/cardano-treasury-funded-entities/intersect';

describe('paired group and entity (#535)', () => {
  beforeEach(() => {
    const backend = Cypress.expose('backendUrl') as string;
    for (const path of [
      '/funding-groups',
      '/funding-groups/intersect',
      '/entities/intersect',
    ])
      cy.intercept('GET', `${backend}${path}`, (request) => request.continue());
  });
  for (const width of [375, 1280]) {
    it(`${width}px: follows the reciprocal links without duplicating identity or funding`, () => {
      cy.viewport(width, 900);
      cy.visit(groupPath);
      cy.get('main h1').should('have.length', 1).and('have.text', 'Intersect');
      cy.get('[role="group"][aria-labelledby]')
        .first()
        .within(() => {
          cy.get('img').should('not.exist');
          cy.contains('Entity-only organisation biography.').should(
            'not.exist',
          );
          cy.contains('Official website').should('not.exist');
        });
      cy.get('main').should('not.contain.text', 'Claim this profile');
      cy.get('main [role="group"] [data-link-block="entity"] > a')
        .should('have.length', 1)
        .focus();
      cy.press(Cypress.Keyboard.Keys.ENTER);
      cy.location('pathname').should('eq', entityPath);
      cy.get('main h1').should('have.text', 'Intersect');
      cy.contains('Entity-only organisation biography.').should('be.visible');
      cy.get(
        '[data-entity-section="funds"], [data-entity-section="proposals"], [data-cycle-figures]',
      ).should('not.exist');
      cy.get('[data-entity-section="governance-actions"]').should('be.visible');
      cy.contains('a', 'Go to the group page')
        .should('have.attr', 'href', groupPath)
        .click();
      cy.location('pathname').should('eq', groupPath);
      cy.get('main h1').should('have.text', 'Intersect');
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        );
      });
    });
  }
});
