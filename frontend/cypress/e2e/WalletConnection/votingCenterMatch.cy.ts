const credential = 'stake_test1fixture';
const current = 'drep1current';

it('keeps Your record visible when no DRep reaches five shared actions', () => {
  const api = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${api}/auth/governance/session`, {
    role: 'delegator',
    credential,
    delegatedTo: current,
    expiresAt: '2099-01-01T00:00:00Z',
  });
  cy.intercept('GET', `${api}/voting-center/record`, {
    credential,
    currentPeriod: 'current',
    actions: [],
    periods: [
      {
        id: 'current',
        drep: current,
        name: 'Current DRep',
        fromEpoch: 600,
        toEpoch: null,
        counts: { matched: 0, different: 0, didNotVote: 0, waiting: 0 },
      },
    ],
  });
  cy.intercept(
    {
      method: 'GET',
      pathname: '/voting-center/record/replies',
      query: { page: '1' },
    },
    { replies: [], hasMore: false },
  ).as('replies');
  cy.intercept(
    {
      method: 'GET',
      pathname: '/dreps',
      query: { sort: 'match', order: 'desc' },
    },
    {
      data: [
        {
          view: current,
          match: { percentage: null, matchedActions: 3, sharedActions: 4 },
        },
      ],
    },
  ).as('matches');
  cy.viewport(375, 800);
  cy.visit('/en/voting-center/record');
  cy.wait(['@matches', '@replies']);
  cy.contains('h1', 'Your record').should('be.visible');
  cy.contains('Too few shared actions.').should('be.visible');
  cy.contains('button', 'Redelegate').should('not.exist');
  cy.contains('a', 'Compare every DRep in the directory').should(
    'have.attr',
    'href',
    '/en/dreps/list',
  );
});

export {};
