import './e2e';

// Only this isolated runner has a real local fixture API for SSR and hydration.
beforeEach(() => {
  const api = Cypress.expose('backendUrl') as string;
  const origin = new URL(api);
  expect(origin.protocol).to.eq('http:');
  expect(['127.0.0.1', 'localhost']).to.include(origin.hostname);
  cy.intercept('GET', `${api}/dreps/*/gov-actions-votes?*`, {
    data: [],
    totalItems: 0,
    currentPage: 1,
    itemsPerPage: 5,
    totalPages: 0,
    totals: null,
    totalsReason: 'no_closed_actions',
    updatedAt: null,
    epoch: 600,
    chainEpoch: 600,
  });
  for (const endpoint of ['voter', 'governance-participation'])
    cy.intercept('GET', `${api}/dreps/*/${endpoint}`, (request) =>
      request.continue(),
    );
});
