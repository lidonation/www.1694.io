export {};
import fixture from '../../fixtures/cycle-proposal-list.json';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';
const groups = catalogue.groups.slice(0, 2).map((group) => ({
  ...group,
  cycles: catalogue.cycles
    .filter((c) => c.groupSlug === group.slug)
    .map((c) => ({ ...c, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((c) => c.groupSlug === group.slug).at(-1)?.slug ??
    null,
}));
function setup() {
  cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
  cy.intercept('GET', '**/epochs/latest/parameters', { epoch: 594 });
  cy.intercept('GET', '**/misc/epochs/first', {
    no: 0,
    start_time: 1506203091,
  });
  cy.intercept('GET', '**/funding-groups', groups);
  cy.intercept('GET', '**/funding-groups/*/cycles/*', {
    group: catalogue.groups[0],
    cycle: catalogue.cycles[0],
  });
  cy.intercept('GET', '**/funding-groups/*/cycles/*/summary', {
    statusCode: 503,
    body: {},
  });
  cy.intercept(
    { method: 'GET', pathname: '/actions-proposals/freshness' },
    { final: true, stale: false, readAt: '2026-11-19' },
  );
  cy.intercept({ method: 'GET', pathname: '/actions-proposals' }, (req) => {
    const query = new URL(req.url).searchParams;
    const body = structuredClone(fixture);
    body.current_page = Number(query.get('page') ?? '1');
    body.droppedFilters = query.has('unknown-filter') ? ['unknown-filter'] : [];
    if (
      query.get('search') &&
      !fixture.data[0].title
        .toLowerCase()
        .includes(query.get('search')!.toLowerCase())
    ) {
      body.data = [];
      body.total = 0;
      body.last_page = 1;
    }
    if (query.get('group') === 'amaru')
      Object.assign(body, {
        group: 'amaru',
        groupName: 'Amaru',
        cycle: null,
        cycleLabel: null,
        data: [],
        total: 0,
        last_page: 1,
        recordState: 'no-cycle',
      });
    req.reply(body);
  }).as('list');
}
describe('#370 cycle list API integration', () => {
  beforeEach(setup);
  for (const width of [375, 768, 1280]) {
    it(`renders source rows and final freshness without overflow at ${width}px in both themes`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/cardano-governance-proposals');
      cy.wait('@list');
      cy.contains('is closed and its record is final.').should('be.visible');
      cy.get('[data-slot=proposal-cards] article').should('have.length', 2);
      cy.contains('Milestone payments').should('be.visible');
      // #564: the API's ledger names are shown as words, never raw.
      cy.get('[data-testid=onchain-line]')
        .first()
        .should('contain.text', 'Treasury withdrawal · ')
        .and('not.contain.text', 'enacted');
      cy.get('[data-slot=proposal-cards]').should(
        'not.contain.text',
        'TreasuryWithdrawals',
      );
      cy.location('search')
        .should('include', 'group=intersect')
        .and('include', 'cycle=2025-cardano-budget');
      cy.get('body').then(($body) =>
        expect($body[0].scrollWidth).to.be.at.most(width),
      );
      cy.screenshot(`cycle-list-${width}-light`);
      cy.get('html').invoke('attr', 'data-theme', 'dark');
      cy.get('body').then(($body) =>
        expect($body[0].scrollWidth).to.be.at.most(width),
      );
      cy.screenshot(`cycle-list-${width}-dark`);
    });
  }
  it('opens an on-chain proposal from its card and on reload', () => {
    const proposal = fixture.data[0];
    const recordPath = `/en/cardano-governance-proposals/${encodeURIComponent(proposal.id)}`;
    cy.visit('/en/cardano-governance-proposals');
    cy.wait('@list');
    cy.contains('[data-slot=proposal-cards] article', proposal.title).within(
      () => cy.contains('a', 'View proposal').click(),
    );
    cy.location('pathname').should('equal', recordPath);
    cy.get('article[data-proposal-state="found"] h1').should(
      'contain.text',
      proposal.title,
    );
    cy.reload();
    cy.get('article[data-proposal-state="found"] h1').should(
      'contain.text',
      proposal.title,
    );
  });
  for (const width of [375, 1280]) {
    it(`selects several cycles without closing the menu or overflowing at ${width}px`, () => {
      const first = groups[0].cycles[0];
      const second = {
        ...first,
        slug: 'second-cycle',
        label: 'Second cycle',
        position: first.position + 1,
      };
      cy.intercept('GET', '**/funding-groups', [
        { ...groups[0], cycles: [first, second] },
      ]);
      cy.intercept({ method: 'GET', pathname: '/actions-proposals' }, (req) => {
        const cycle = new URL(req.url).searchParams.get('cycle') ?? first.slug;
        req.reply({
          ...fixture,
          cycle,
          cycles: [first, second]
            .filter(({ slug }) => cycle.split(',').includes(slug))
            .map(({ slug, label, state }) => ({
              slug,
              label,
              state,
              hasAwardReports: false,
            })),
        });
      }).as('cycles');
      cy.viewport(width, 900);
      cy.visit('/en/cardano-governance-proposals');
      cy.wait('@cycles');
      cy.contains('[role="combobox"]', 'Cycle').click();
      cy.contains('[role="option"]', 'Second cycle').click();
      cy.location('search').should((search) =>
        expect(new URLSearchParams(search).get('cycle')).to.equal(
          `second-cycle,${first.slug}`,
        ),
      );
      cy.get('[role="listbox"]').should('be.visible');
      cy.screenshot(`cycle-list-several-open-${width}`);
      cy.get('body').type('{esc}');
      cy.contains('[role="combobox"]', 'Cycle: 2 selected').should(
        'be.visible',
      );
      cy.get('[data-slot=proposal-cards] li')
        .first()
        .should('contain.text', first.label);
      cy.get('body').then(($body) =>
        expect($body[0].scrollWidth).to.be.at.most(width),
      );
      cy.get('[data-slot=cycle-summary] [aria-busy=true]').should('not.exist');
      cy.screenshot(`cycle-list-several-${width}`);
    });
  }
  it('search changes the URL, resets page, and downloads through one filtered CSV request', () => {
    cy.intercept('GET', '**/actions-proposals/download*', {
      headers: { 'content-type': 'text/csv' },
      body: 'title\r\nMidgard\r\n',
    }).as('csv');
    cy.visit('/en/cardano-governance-proposals?page=2');
    cy.wait('@list');
    cy.get('form[aria-label="Search proposals"] input[type="search"]')
      .filter(':visible')
      .should('have.length', 1)
      .type('Midgard{enter}');
    cy.location('search')
      .should('include', 'search=Midgard')
      .and('not.include', 'page=2');
    cy.contains('button', 'Download CSV').click();
    cy.wait('@csv').then(({ request }) => {
      expect(request.url).to.include('search=Midgard');
      expect(new URL(request.url).searchParams.has('page')).to.equal(false);
    });
  });
  it('names dropped filters, corrects the URL, and shows the no-cycle group honestly', () => {
    cy.visit('/en/cardano-governance-proposals?unknown-filter=value');
    cy.contains('Removed filters: unknown-filter.').should('be.visible');
    cy.location('search').should('not.include', 'unknown-filter');
    cy.contains('[role="combobox"]', 'Group').click();
    cy.contains('[role="option"]', 'Amaru').click();
    cy.location('search').should('include', 'group=amaru');
    cy.contains(
      'No source-dated cycle is published for this group yet.',
    ).should('be.visible');
    cy.contains('button', 'Download CSV').should('be.disabled');
  });
  it('drops a poll-only sort when selecting a non-poll group', () => {
    cy.visit(
      '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget&sort=pollYesShare',
    );
    cy.wait('@list');
    cy.contains('[role="combobox"]', 'Group').click();
    cy.contains('[role="option"]', 'Amaru').click();
    cy.location('search').should('include', 'group=amaru');
    cy.location('search').should('not.include', 'sort=');
    cy.contains(
      'No source-dated cycle is published for this group yet.',
    ).should('be.visible');
  });
  it('source errors are not disguised as empty results or zero figures', () => {
    cy.intercept(
      { method: 'GET', pathname: '/actions-proposals' },
      { statusCode: 503, body: {} },
    );
    cy.visit('/en/cardano-governance-proposals');
    cy.get('[role=alert]', { timeout: 20000 })
      .should('contain', 'Proposals could not be loaded')
      .and('contain', 'The proposal source is unavailable.');
    cy.get('[data-slot=proposal-cards] article').should('not.exist');
    cy.contains('No proposals match').should('not.exist');
    cy.contains('No records yet').should('not.exist');
  });
});

it('lists a synced off-chain proposal alongside the on-chain rows', () => {
  setup();
  const id = '69fdc9b261c4f060e2fef6c9';
  const body = {
    ...fixture,
    total: 3,
    cycleTotals: { ...fixture.cycleTotals, offchainOnly: 1 },
    data: [
      ...fixture.data,
      {
        ...fixture.data[0],
        id,
        title: 'Synced Intersect proposal',
        action: null,
        poll: null,
        upstream: { moduleId: id, ekklesiaId: null, withdrawn: true },
      },
    ],
  };
  cy.intercept({ method: 'GET', pathname: '/actions-proposals' }, body).as(
    'mixedList',
  );
  cy.intercept(
    { method: 'GET', pathname: '/actions-proposals/freshness' },
    {
      basis: 'upstream-sync',
      final: false,
      stale: true,
      readAt: '2026-12-17T17:00:00.000Z',
    },
  );
  cy.visit('/en/cardano-governance-proposals');
  cy.wait('@mixedList');
  cy.get('[data-slot=proposal-cards] article').should('have.length', 3);
  cy.contains('1 synced proposal without an on-chain action').should(
    'be.visible',
  );
  cy.contains('Updated hourly from Intersect').should('be.visible');
  cy.contains(
    'The last successful Intersect sync was more than two hours ago.',
  ).should('be.visible');
  cy.contains(
    '[data-slot=proposal-cards] article',
    'Synced Intersect proposal',
  ).within(() => {
    cy.contains('Withdrawn').should('be.visible');
    cy.contains('Off-chain · Intersect').should('be.visible');
    cy.contains('a', 'View proposal')
      .should('have.attr', 'href')
      .and('include', id);
  });
});
