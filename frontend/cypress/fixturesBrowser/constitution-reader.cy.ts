const route = '/en/learn/cardano-governance-constitution';

describe('Constitution reader', () => {
  it('fits a 320px viewport and links the mobile contents to the document', () => {
    cy.viewport(320, 900);
    cy.visit(route);
    cy.get('.constitution-reader h1').should('have.length', 1);
    cy.get('.constitution-reader [lang=en] h3#article-i').should('be.visible');
    cy.get('nav[aria-label="On this page"] button').click();
    cy.get(
      'nav[aria-label="On this page"] a[href="#article-i"]:visible',
    ).click();
    cy.location('hash').should('equal', '#article-i');
    cy.get(
      'nav[aria-label="On this page"] a[href="#article-i"]:visible',
    ).should('have.attr', 'aria-current', 'location');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(320),
    );
  });

  it('uses a sticky side card at 1536px and retains the canonical on older views', () => {
    cy.viewport(1536, 900);
    cy.visit(`${route}?version=2.3`);
    cy.contains('This version was not ratified').should('be.visible');
    cy.get('link[rel=canonical]')
      .should('have.attr', 'href')
      .and('match', new RegExp(`${route}$`));
    cy.get('.constitution-reader h1').should('have.length', 1);
    cy.get('.constitution-card')
      .should('have.css', 'position', 'sticky')
      .then(([$card]) => {
        const card = $card.getBoundingClientRect();
        cy.get('.constitution-reader .cip-body').then(([$body]) => {
          expect(card.left).to.be.greaterThan(
            $body.getBoundingClientRect().right,
          );
          expect(card.width).to.be.closeTo(296, 1);
          expect($body.getBoundingClientRect().width).to.be.closeTo(720, 1);
        });
      });
  });
});
