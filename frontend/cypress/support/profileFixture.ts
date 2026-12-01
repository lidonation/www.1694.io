import './e2e';
import { emptyDRepVotes } from './profileStubs';

// Only this isolated runner has a real local fixture API for SSR and hydration.
beforeEach(() => {
  const api = Cypress.expose('backendUrl') as string;
  const origin = new URL(api);
  expect(origin.protocol).to.eq('http:');
  expect(['127.0.0.1', 'localhost']).to.include(origin.hostname);
  cy.intercept('GET', `${api}/dreps/*/gov-actions-votes?*`, emptyDRepVotes);
  cy.intercept('GET', `${api}/notes/drep/*`, (request) => request.continue());
  for (const endpoint of ['voter', 'governance-participation'])
    cy.intercept('GET', `${api}/dreps/*/${endpoint}`, (request) =>
      request.continue(),
    );
});
