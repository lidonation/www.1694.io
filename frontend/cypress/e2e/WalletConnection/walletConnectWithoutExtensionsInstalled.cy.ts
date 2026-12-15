import { openWalletLogin } from '../../support/walletMenu';

describe('Sign in without a governance wallet', () => {
  it('offers recovery and CardanoSigner sign-in in one modal', () => {
    cy.viewport(375, 900);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
    cy.visit('/en', {
      onBeforeLoad(win) {
        win.cardano = {};
      },
    });
    cy.wait('@firstEpoch', { timeout: 30000 });
    cy.get('header button[aria-label="Wallet"]').click();
    openWalletLogin();
    cy.get('[role="dialog"]')
      .should('have.length', 1)
      .within(() => {
        cy.contains('No governance wallet found in this browser').should(
          'be.visible',
        );
        cy.contains('button', 'Reload page').should('be.visible');
        cy.contains('button', 'Use CardanoSigner').click();
        cy.contains('[role="tab"]', 'CardanoSigner').should(
          'have.attr',
          'aria-selected',
          'true',
        );
        cy.contains('button', 'Sign in to your account only').click();
        cy.contains('label', 'Stake address').should('be.visible');
        cy.contains('button', 'Get signing data').should('be.disabled');
      });
    cy.get('[role="dialog"]').should('have.length', 1);
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.focused().should('have.attr', 'aria-label', 'Wallet');
  });
});
