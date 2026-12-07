const base = '/en/dreps/list?s=directory-layout-fixture';
const results = () => cy.get('main [data-directory-slot="directory-results"]');
const sort = () =>
  cy
    .contains('[role="combobox"]', 'Match with me, best first')
    .filter(':visible');
const session = {
  role: 'delegator',
  credential: 'fixture',
  expiresAt: '2099-12-01T00:00:00Z',
};
const rows = [
  {
    view: 'drep-match-high',
    given_name: 'Higher agreement',
    match: { percentage: 86, matchedActions: 12, sharedActions: 14 },
  },
  {
    view: 'drep-match-low',
    given_name: 'Lower agreement',
    match: { percentage: 60, matchedActions: 3, sharedActions: 5 },
  },
  {
    view: 'drep-match-few',
    given_name: 'Too few actions',
    match: { percentage: null, matchedActions: 2, sharedActions: 3 },
  },
  { view: 'drep_always_abstain', given_name: null, match: null },
];
beforeEach(() => {
  cy.intercept('GET', '**/voting-center/notifications', { statusCode: 401 });
});

const page = {
  matchEligible: true,
  data: rows,
  totalItems: 40,
  currentPage: 1,
  totalPages: 2,
};

function mockMatch() {
  cy.intercept('GET', '**/auth/governance/session', { body: session });
  cy.intercept(
    { method: 'GET', pathname: '/api/dreps', query: { includeMatch: 'true' } },
    (req) => {
      const asc = req.query.order === 'asc';
      req.reply({
        body: {
          ...page,
          data: asc ? [rows[1], rows[0], ...rows.slice(2)] : rows,
          currentPage: Number(req.query.page),
        },
      });
    },
  ).as('match');
}

for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`${width}px ${theme}: Match sort and scores stay after the existing figures`, () => {
      const entry = (id: string) =>
        results().find(
          `[data-testid="drep-id-${id}${width === 375 ? '-card' : ''}"]`,
        );
      mockMatch();
      cy.viewport(width, 900);
      cy.visit(`${base}&sort=match&order=desc`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.wait('@match').its('request.query').should('include', {
        sort: 'match',
        order: 'desc',
        s: 'directory-layout-fixture',
      });
      entry('drep-match-high')
        .should('be.visible')
        .should('include.text', 'Match 86%, 12 of 14 shared actions');
      entry('drep-match-few')
        .should('be.visible')
        .should('contain.text', '3 shared, too few');
      entry('drep_always_abstain')
        .should('be.visible')
        .find(width === 375 ? 'dd' : 'td')
        .last()
        .should('have.text', '—');
      if (width === 375) {
        entry('drep-match-high')
          .should('be.visible')
          .find('dt')
          .last()
          .should('have.text', 'Match');
      } else {
        results().contains('th', 'Votes').should('be.visible');
        results()
          .find('th')
          .last()
          .should('have.attr', 'aria-sort', 'descending')
          .and('contain.text', 'Match');
      }
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
      );
      sort().click();
      cy.contains('[role="option"]', 'Match with me, lowest first').click();
      cy.wait('@match')
        .its('request.query')
        .should('include', { sort: 'match', order: 'asc', page: '1' });
      results()
        .find('[data-testid^="drep-id-"]')
        .filter(':visible')
        .first()
        .should('contain.text', 'Lower agreement');
    });
  }
}

it('falls back to the public list on a signed-out Match link', () => {
  cy.intercept('GET', '**/auth/governance/session', { statusCode: 401 });
  cy.visit(`${base}&sort=match&order=asc`);
  results().should(
    'contain.text',
    'Sign in and signal on actions to see how each DRep matches you.',
  );
  results().find('th').last().should('contain.text', 'Votes');
});

it('keeps the public rows on failure and retries the requested sort', () => {
  mockMatch();
  cy.intercept(
    {
      method: 'GET',
      pathname: '/api/dreps',
      query: { includeMatch: 'true' },
      times: 1,
    },
    { statusCode: 503 },
  ).as('outage');
  cy.visit(`${base}&sort=match&order=asc`);
  cy.wait('@outage');
  results()
    .should('contain.text', 'Match could not load')
    .and('contain.text', 'Ada Lovelace');
  results().find('th').last().should('contain.text', 'Votes');
  results().contains('button', 'Try again').click();
  cy.wait('@match');
  results()
    .find('[data-testid^="drep-id-"]')
    .filter(':visible')
    .first()
    .should('contain.text', 'Lower agreement');
});

it('shows a different prompt when the delegator has no signals', () => {
  cy.intercept('GET', '**/auth/governance/session', { body: session });
  cy.intercept(
    { method: 'GET', pathname: '/api/dreps', query: { includeMatch: 'true' } },
    { body: { ...page, matchEligible: undefined, data: [] } },
  );
  cy.visit(`${base}&sort=match&order=asc`);
  results().should(
    'contain.text',
    'Signal on actions in the Voting Center to see how each DRep matches you.',
  );
  results().find('th').last().should('contain.text', 'Votes');
});

export {};
