export function stubProposalShell() {
  cy.intercept('GET', '**/api/auth/session', { statusCode: 401, body: {} });
  cy.intercept('GET', '**/api/dreps/epochs/latest/parameters', {
    epoch: 594,
    gov_action_lifetime: 6,
  });
  cy.intercept('GET', '**/api/misc/epochs/first', {
    no: 1,
    start_time: '2022-10-25T00:00:00Z',
  });
}
