const groupsPath = '/en/cardano-mbos-groups';
const groupsFixture = (enabled: boolean) =>
  cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
    enabled,
  });
const groupContent = () => cy.get('main [data-slot="main"]');
const groupSources = () => cy.get('main aside');

// Cycle figures (#533) are read in the browser and have their own spec. Here
// they stay unavailable; the alias records which cycle the page asked for.
const cycleFigures = () => {
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${backend}/funding-groups/*/cycles/*`, {
    statusCode: 503,
    body: {},
  }).as('cycleRead');
  cy.intercept('GET', `${backend}/funding-groups/*/cycles/*/summary`, {
    statusCode: 503,
    body: {},
  });
};
const cyclesRead = (check: (paths: string[]) => void) =>
  cy
    .get<{ request: { url: string } }[]>('@cycleRead.all')
    .should((calls) =>
      check(calls.map(({ request }) => new URL(request.url).pathname)),
    );

describe('MBOs & Groups group page (#531)', () => {
  beforeEach(() => {
    groupsFixture(true);
    const backend = Cypress.expose('backendUrl') as string;
    cy.request('GET', `${backend}/funding-groups`).then(({ body }) => {
      cy.intercept('GET', `${backend}/funding-groups`, { body });
    });
    cycleFigures();
  });
  afterEach(() => groupsFixture(false));

  it('search "Amaru", open it, follow PRAGMA, and Back twice returns to the search', () => {
    cy.visit(groupsPath);
    cy.get('main input[type="search"]').type('Amaru');
    cy.location('search').should('eq', '?q=Amaru');
    cy.contains('main h3 a', 'Amaru').click();
    cy.location('pathname').should('eq', `${groupsPath}/amaru`);
    cy.get('main h1').should('have.text', 'Amaru').and('be.focused');
    groupContent().contains('a', 'A project of: PRAGMA').click();
    cy.location('pathname').should('eq', `${groupsPath}/pragma`);
    cy.get('main h1').should('have.text', 'PRAGMA').and('be.focused');
    groupContent().contains('a', 'Related project: Amaru').should('be.visible');
    cy.go('back');
    cy.get('main h1').should('have.text', 'Amaru');
    cy.go('back');
    cy.location('pathname').should('eq', groupsPath);
    cy.location('search').should('eq', '?q=Amaru');
    cy.get('main input[type="search"]').should('have.value', 'Amaru');
  });

  it('"All MBOs & Groups" opens the unfiltered directory; Back still restores the filtered one', () => {
    cy.visit(`${groupsPath}?kind=mbo`);
    cy.contains('main h3 a', 'Intersect').click();
    cy.get('main h1').should('have.text', 'Intersect');
    groupContent().contains('a', 'All MBOs & Groups').click();
    cy.location('pathname').should('eq', groupsPath);
    cy.location('search').should('eq', '');
    cy.go('back');
    cy.get('main h1').should('have.text', 'Intersect');
    cy.go('back');
    cy.location('search').should('eq', '?kind=mbo');
  });

  it('external links carry ↗ and say they leave 1694.io', () => {
    cy.visit(`${groupsPath}/intersect`);
    groupContent()
      .contains('a', 'Official website')
      .should('have.attr', 'href', 'https://intersectmbo.org/')
      .and('have.attr', 'target', '_blank')
      .and('have.attr', 'rel', 'noopener noreferrer')
      .and(
        'have.attr',
        'aria-label',
        'Official website on intersectmbo.org, opens in a new tab',
      )
      .find('svg')
      .should('exist');
    groupSources()
      .find('a[target="_blank"]')
      .should('have.length.at.least', 2)
      .each(($link) => {
        expect($link.attr('aria-label')).to.match(/opens in a new tab$/);
        expect($link.find('svg')).to.have.length(1);
      });
  });

  for (const [width, beside] of [
    [375, false],
    [768, false],
    [1023, false],
    [1024, true],
    [1536, true],
  ] as const) {
    it(`at ${width}px the sources ${beside ? 'share the grid' : 'follow the content'} in DOM and visual order`, () => {
      cy.viewport(width, 900);
      cy.visit(`${groupsPath}/amaru`);
      cy.get('main h1').should('have.text', 'Amaru');
      groupContent().then(($main) =>
        groupSources().then(($aside) => {
          // DOM order is fixed: content, then sources.
          expect(
            $main[0].compareDocumentPosition($aside[0]) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).to.be.greaterThan(0);
          const content = $main[0].getBoundingClientRect();
          const sources = $aside[0].getBoundingClientRect();
          if (beside) {
            expect(sources.left).to.be.at.least(content.right);
            expect(sources.top).to.be.closeTo(content.top, 1);
            // About two thirds and one third.
            expect(
              content.width / (content.width + sources.width),
            ).to.be.within(0.6, 0.72);
          } else {
            expect(sources.top).to.be.at.least(content.bottom);
          }
        }),
      );
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        ),
      );
    });
  }

  describe('funding process (#532)', () => {
    const fundingProcess = () =>
      cy.contains('main h2', 'Funding process').closest('section');

    it('Intersect: choose a cycle, then View budget records opens the list with that exact group and cycle', () => {
      const backend = Cypress.expose('backendUrl') as string;
      const query = {
        group: 'intersect',
        cycle: '2025-cardano-budget',
      };
      cy.intercept(
        { method: 'GET', url: `${backend}/actions-proposals?*`, query },
        { fixture: 'cycle-proposal-list.json' },
      );
      cy.intercept(
        {
          method: 'GET',
          url: `${backend}/actions-proposals/freshness?*`,
          query,
        },
        { body: { stale: false } },
      );
      cy.visit(`${groupsPath}/intersect`);
      fundingProcess()
        .find('[role="combobox"]')
        .should('contain.text', 'Cardano Budget 2026 · Closed')
        .click();
      cy.contains('[role="option"]', '2025 Cardano Budget · Closed').click();
      cy.location('pathname').should('eq', `${groupsPath}/intersect`);
      cy.location('search').should('eq', '?cycle=2025-cardano-budget');
      fundingProcess()
        .should('contain.text', 'the threshold was over 50%')
        .find('time')
        .first()
        .should('have.attr', 'datetime', '2025-04-01');
      // The figures follow the cycle the process shows.
      cyclesRead((paths) =>
        expect(paths).to.include(
          '/funding-groups/intersect/cycles/2025-cardano-budget',
        ),
      );
      fundingProcess().contains('a', 'View budget records').click();
      cy.location('pathname').should('eq', '/en/cardano-governance-proposals');
      cy.location('search').should(
        'eq',
        '?group=intersect&cycle=2025-cardano-budget',
      );
    });

    it('the cycle menu opens and closes by keyboard; Escape returns focus to it', () => {
      cy.visit(`${groupsPath}/intersect`);
      fundingProcess().find('[role="combobox"]').as('menu').focus();
      cy.get('@menu').trigger('keydown', { key: 'ArrowDown' });
      cy.get('@menu').should('have.attr', 'aria-expanded', 'true');
      cy.get('[role="listbox"]').should('be.visible');
      cy.focused().trigger('keydown', { key: 'Escape' });
      cy.get('@menu').should('have.attr', 'aria-expanded', 'false');
      cy.get('@menu').should('have.focus');
      cy.location('search').should('eq', '');
    });

    it('an unknown cycle shows the default with a notice, and the address drops it', () => {
      cy.visit(`${groupsPath}/intersect?cycle=cardano-budget-2030`);
      cy.location('search').should('eq', '');
      fundingProcess()
        .should(
          'contain.text',
          'We could not find the cycle “cardano-budget-2030”, so this shows Cardano Budget 2026.',
        )
        .find('[role="combobox"]')
        .should('contain.text', 'Cardano Budget 2026');
      cyclesRead((paths) => {
        expect(paths).to.include(
          '/funding-groups/intersect/cycles/cardano-budget-2026',
        );
        expect(paths).not.to.include(
          '/funding-groups/intersect/cycles/cardano-budget-2030',
        );
      });
    });

    it('dates not confirmed and PRAGMA: no selector or figures, and the right handoffs', () => {
      cy.visit(`${groupsPath}/amaru`);
      fundingProcess()
        .should('contain.text', 'Cycle dates are not yet confirmed')
        .and('contain.text', 'Current cycle unavailable — dates not confirmed.')
        .find('[role="combobox"]')
        .should('not.exist');
      fundingProcess()
        .contains('a', 'View budget records')
        .should(
          'have.attr',
          'href',
          '/en/cardano-governance-proposals?group=amaru',
        );
      cy.visit(`${groupsPath}/pragma`);
      fundingProcess()
        .should(
          'contain.text',
          'PRAGMA does not receive, administer or deploy project funding. Amaru has its own funding record.',
        )
        .invoke('text')
        .should('not.match', /\d/);
      fundingProcess()
        .contains('a', 'Explore Amaru')
        .should('have.attr', 'href', `${groupsPath}/amaru`)
        .click();
      cy.location('pathname', { timeout: 10000 }).should(
        'eq',
        `${groupsPath}/amaru`,
      );
      cy.get('main h1').should('have.text', 'Amaru');
    });
  });

  it('an unknown group is the site not-found page, never another group', () => {
    cy.request({ url: `${groupsPath}/txpipe`, failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
});
