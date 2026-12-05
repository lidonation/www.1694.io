import 'cypress-axe';

describe('Entity attribution on action and proposal pages (#506)', () => {
  before(() => {
    // Compile the missing-profile route before HMR connects to the test page.
    cy.request({
      url: '/en/cardano-treasury-funded-entities/kijani-labs',
      failOnStatusCode: false,
    });
  });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`names the same entity accessibly at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/dev/entity-attribution', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('[data-entity-line]').should('have.length', 2);
        cy.get('[data-sample="action"] [data-entity-line]').should(
          'contain.text',
          'Tied to this action by the public record',
        );
        cy.get('[data-sample="proposal"] h1')
          .next()
          .should('have.attr', 'data-entity-line');
        cy.get('[data-entity-line] a').each(($link) => {
          expect($link.attr('href')).to.equal(
            '/en/cardano-treasury-funded-entities/kijani-labs',
          );
          expect($link.attr('aria-label'))
            .to.include('Kijani Labs')
            .and.include('Claimed · wallet linked');
        });
        cy.get('[data-entity-line]').each(($line) => {
          expect($line[0].scrollWidth).to.be.at.most($line[0].clientWidth);
        });
        cy.get('[data-entity-line] a').first().focus().should('be.focused');
        cy.injectAxe();
        cy.checkA11y('[data-sample="action"]');
        cy.checkA11y('[data-sample="proposal"]');
        cy.screenshot(`entity-attribution-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.contains('button', 'Remove sample entity').click();
        cy.get('[data-entity-line]').should('not.exist');
        cy.contains('No entity has claimed this action.').should('not.exist');
        cy.contains('Submitted by').should('not.exist');
        cy.checkA11y('[data-sample="action"]');
      });
});
