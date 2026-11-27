describe('Learn CIP-1694 entry', () => {
  for (const locale of ['en', 'de']) {
    it(`opens the CIP reader without leaving ${locale}`, () => {
      cy.viewport(1280, 900);
      cy.visit(`/${locale}/dreps`);
      cy.get('header [data-slot="navigation-menu-trigger"]').last().click();
      cy.get(`header a[href="/${locale}/learn/cip-1694"]`).click();
      cy.location('pathname').should('eq', `/${locale}/learn/cip-1694`);
      cy.get('main h1').should('have.text', 'CIP-1694');
      cy.get('#history-of-the-conversation').should('exist');
    });
  }
});
