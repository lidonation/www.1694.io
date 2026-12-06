// ***********************************************************
// This example support/e2e.ts is processed and
// loaded automatically before your test files.
//
// This is a great place to put global configuration and
// behavior that modifies Cypress.
//
// You can change the location of this file or turn off
// automatically serving support files with the
// 'supportFile' configuration option.
//
// You can read more here:
// https://on.cypress.io/configuration
// ***********************************************************

// Import commands.js using ES2015 syntax:
import './commands';
import outlook from '../fixtures/governance-outlook.json';

// Alternatively you can use CommonJS syntax:
// require('./commands')

// Registered before per-spec intercepts, so those can override these fixtures.
// Any unstubbed API call fails instead of silently reaching a real service.
beforeEach(() => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept(`${backend}/**`, (request) => {
    throw new Error(`Unstubbed API request: ${request.method} ${request.url}`);
  });
  cy.intercept('GET', `${backend}/auth/session`, { statusCode: 401, body: {} });
  cy.intercept('POST', `${backend}/auth/logout`, { success: true });
  cy.intercept('GET', `${backend}/entities/*/me`, {
    state: 'not_signed_in',
    claimPending: false,
  });
  cy.intercept('GET', `${backend}/dreps?*`, {
    fixture: 'drepresexample.json',
  });
  cy.intercept('GET', `${backend}/dreps/epochs/latest/parameters`, {
    epoch: 400,
    gov_action_lifetime: 6,
  });
  cy.intercept('GET', `${backend}/misc/epochs/first`, {
    no: 1,
    start_time: '2022-10-25T00:00:00Z',
  });
  cy.intercept('GET', `${backend}/metrics*`, {
    totalProposals: 1,
    totalAda: 1000,
    meanUsdToAdaConversionRate: 1,
    medianUsdToAdaConversionRate: 1,
    modeUsdToAdaConversionRate: 1,
    intersectNamedAdministrator: 0,
  });
  cy.intercept(
    { method: 'GET', pathname: new URL(`${backend}/misc/metrics`).pathname },
    {
      ...outlook,
      updatedAt: new Date().toISOString(),
    },
  );
});

// Home is present in shell journeys too; specs override this empty feed as needed.
beforeEach(() => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${backend}/misc/activity?*`, {
    items: [],
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: 0,
    updatedGroups: [],
    headCursor: null,
  });
});
