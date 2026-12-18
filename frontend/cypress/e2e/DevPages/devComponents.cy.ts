describe('development-only pages', () => {
  it('leaves the note-response fixture out of the production build', () => {
    cy.request({ url: '/en/dev/note-responses', failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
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
