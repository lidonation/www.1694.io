import { fixtureStake } from '../support/accountFixtures';
const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
for (const width of [375, 1280]) {
  it(`English profiles and Preferences at ${width}px`, () => {
    cy.viewport(width, 1000);
    cy.weblateVisit(`/en/dreps/${id}`);
    cy.contains('h1', 'Ada Lovelace').should('be.visible');
    cy.weblate('profile-public');
    cy.intercept('GET', `${Cypress.expose('backendUrl')}/dreps/*/delegators*`, {
      currentEpoch: 600,
      data: [
        {
          stakeAddress: fixtureStake,
          votingPower: '4218402.11',
          delegationEpoch: 599,
          delegationTime: '2026-03-14T12:00:00Z',
        },
      ],
      currentPage: 1,
      itemsPerPage: 24,
      totalPages: 1,
      totalItems: 1,
    });
    cy.weblateVisit(`/en/dreps/${id}/delegators`);
    cy.contains('main', 'Stake address').should('exist');
    cy.weblate('profile-delegators');
    cy.get('[data-wallet-trigger]').click();
    cy.contains('[role=menuitem]', 'Preferences').click();
    cy.get('[role=dialog]').should('contain', 'Preferences');
    cy.weblate('preferences-default');
    cy.contains('[role=dialog] button', 'Reset to defaults')
      .scrollIntoView()
      .click();
    cy.contains('[role=dialog] button', 'Undo').should('be.visible');
    cy.weblate('preferences-reset');
    cy.contains('[role=dialog] button', 'Done').click();
  });
}
