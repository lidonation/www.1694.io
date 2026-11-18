describe('DRep listing after the dependency upgrade', () => {
  for (const locale of ['en', 'de']) {
    it(`renders fetched rows and locale-safe navigation in ${locale}`, () => {
      cy.intercept('GET', '**/dreps?*', { fixture: 'drepresexample.json' }).as(
        'getDreps',
      );
      cy.visit(`/${locale}/dreps/list`);
      cy.wait('@getDreps').then(({ response }) => {
        const view = response.body.data[0].view;
        cy.get(`[data-testid="drep-id-${view}"]`).should('be.visible');
      });
      cy.get('[data-testid="nav-cip-link"]').should(
        'have.attr',
        'href',
        `/${locale}`,
      );
    });
  }
});
