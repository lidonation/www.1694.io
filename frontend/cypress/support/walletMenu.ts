/** From the open signed-out wallet menu, enter the role-first login dialog. */
export function openWalletLogin() {
  cy.get('[data-testid=wallet-menu-roles]').click();
  cy.get('[role=menuitem][data-role=stakeholder]').click();
  cy.get('[data-testid=login-modal]').should('be.visible');
}
