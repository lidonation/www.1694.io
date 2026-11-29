const publicProfilePath =
  '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';

describe('Public profile (#305)', () => {
  for (const width of [375, 768, 1280])
    for (const theme of ['light', 'dark']) {
      it(`keeps content and controls readable at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(publicProfilePath);
        cy.get('html').invoke('attr', 'data-theme', theme);
        cy.get('main [data-profile-kind]').should('be.visible');
        cy.contains('Published biography visible without JavaScript.').should(
          'be.visible',
        );
        cy.get('main h1')
          .should('have.length', 1)
          .and('have.text', 'Ada Lovelace');
        cy.get('main').within(() => {
          cy.contains('button', 'Delegate').should('be.visible');
          cy.contains('3.12% of total').should('be.visible');
          cy.contains('↑ +0.42%').should('be.visible');
          cy.contains('₳ 10 · 4 withdrawals').should('be.visible');
        });
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`public-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
    }
  it('opens the treasury explanation with Enter and closes with Escape, returning focus', () => {
    cy.visit(publicProfilePath);
    cy.get('button[aria-label="About Treasury withdrawals that passed"]')
      .focus()
      .type('{enter}');
    cy.get('[role="dialog"]')
      .should('be.visible')
      .and('contain', 'Only enacted treasury withdrawals');
    cy.get('[role="dialog"]').type('{esc}');
    cy.get('[role="dialog"]').should('not.exist');
    cy.get(
      'button[aria-label="About Treasury withdrawals that passed"]',
    ).should('have.focus');
  });
  it('exposes definitions on keyboard focus', () => {
    cy.visit(publicProfilePath);
    cy.get('button[aria-label="About Voting power"]').focus();
    cy.get('[role="tooltip"]')
      .should('be.visible')
      .and('contain', 'last epoch boundary');
    cy.get('button[aria-label="About Live stake"]').focus();
    cy.get('[role="tooltip"]')
      .should('be.visible')
      .and('contain', 'delegated to the DRep now');
  });
});
