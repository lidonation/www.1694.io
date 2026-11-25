describe('Home top-nav entry', () => {
  for (const locale of ['en', 'de']) {
    it(`navigates to the CIP-1694 content without leaving ${locale}`, () => {
      cy.viewport(1280, 900);
      cy.visit(`/${locale}/dreps`);
      cy.get('header nav a[aria-label]')
        .should('have.attr', 'href', `/${locale}`)
        .click();
      cy.location('pathname').should('eq', `/${locale}`);
      cy.contains('CIP 1694 - An On-Chain');
    });
  }
});
