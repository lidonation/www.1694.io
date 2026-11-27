describe('Sign in without a governance wallet', () => {
  it('offers recovery and the existing file sign-in in one modal', () => {
    cy.viewport(375, 900);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
    cy.visit('/en', {
      onBeforeLoad(win) {
        win.cardano = {};
      },
    });
    cy.wait('@firstEpoch', { timeout: 30000 });
    cy.get('header button[aria-label="Wallet"]').click();
    cy.contains('[role="menuitem"]', 'Connect wallet').click();
    cy.get('[role="dialog"]')
      .should('have.length', 1)
      .within(() => {
        cy.contains('No governance wallet found in this browser').should(
          'be.visible',
        );
        cy.contains('button', 'Reload page').should('be.visible');
        cy.contains('button', 'Use a login file').click();
        cy.contains('[role="tab"]', 'Login file').should(
          'have.attr',
          'aria-selected',
          'true',
        );
        cy.contains('button', 'Choose login file').should('be.visible');
        cy.contains('button', 'Sign in with file').should('be.disabled');
      });
    cy.get('[role="dialog"]').should('have.length', 1);
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.focused().should('have.attr', 'aria-label', 'Wallet');
  });
});
