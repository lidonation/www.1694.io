describe('development-only pages', () => {
  it('leaves /dev/ownership out of the production build', () => {
    cy.request({ url: '/en/dev/ownership', failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
  it('leaves /dev/components out of the production build', () => {
    cy.request({ url: '/en/dev/components', failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
});
