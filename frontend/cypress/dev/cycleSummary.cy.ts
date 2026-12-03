import 'cypress-axe';
import catalogue from '../../../backend/src/funding-groups/data/catalogue.json';
import previewIntersect from '../../src/tests/fixtures/cycleSummary.preview-intersect.json';

describe('#379 cycle summary', () => {
  it('uses the 1/2/4 grid, four headings, patterns and honest states in both themes', () => {
    cy.visit('/en/dev/cycle-summary');
    cy.injectAxe();
    for (const width of [375, 768, 1280, 1536]) {
      cy.viewport(width, 1000);
      for (const theme of ['light', 'dark']) {
        cy.get(`[data-theme="${theme}"] > [data-summary-sample]`).each(
          (sample) => {
            cy.wrap(sample).find('h3').should('have.length', 4);
            cy.wrap(sample)
              .find('[data-cycle-summary-grid]')
              .should((grid) => {
                expect(
                  getComputedStyle(grid[0]).gridTemplateColumns.split(' ')
                    .length,
                ).to.equal({ 375: 1, 768: 2, 1280: 4, 1536: 4 }[width]);
                expect(grid[0].scrollWidth).to.be.at.most(
                  grid[0].clientWidth + 1,
                );
              });
          },
        );
      }
      if (width === 375 || width === 1280)
        cy.get('[data-theme="light"] > [data-summary-sample="1"]').screenshot(
          `cycle-summary-${width}-light`,
        );
      if (width === 375 || width === 1280)
        cy.get('[data-theme="dark"] > [data-summary-sample="1"]').screenshot(
          `cycle-summary-${width}-dark`,
        );
      cy.get('[data-summary-state="loading"] [data-skeleton]').should(
        'have.length',
        8,
      );
      cy.get('[data-summary-state="error"]').each((card) =>
        cy
          .wrap(card)
          .should('contain.text', 'The figure could not be loaded.')
          .and('not.contain.text', '215,560'),
      );
    }
    cy.get('[data-theme="light"] > [data-summary-sample="1"]')
      .should('contain.text', 'No figure from the group')
      .and('contain.text', 'The two differ by ₳\u00a01.00.');
    cy.get('[data-theme="dark"] > [data-summary-sample="3"]').should(
      'contain.text',
      'Not published',
    );
    cy.get('[data-bar-part="scheduled"]')
      .first()
      .should('have.css', 'background-image')
      .and('contain', 'linear-gradient');
    cy.get('[data-summary-sample]').each((sample) => {
      cy.get('[data-summary-sample], [data-summary-state]').invoke(
        'attr',
        'hidden',
        '',
      );
      cy.wrap(sample).invoke('removeAttr', 'hidden');
      cy.checkA11y(sample[0], undefined, (violations) => {
        if (violations.length)
          throw new Error(
            JSON.stringify(
              violations.map((v) => ({
                id: v.id,
                nodes: v.nodes.map((n) => ({
                  target: n.target,
                  summary: n.failureSummary,
                })),
              })),
            ),
          );
      });
    });
    cy.get('[data-summary-sample], [data-summary-state]').invoke(
      'removeAttr',
      'hidden',
    );
  });
  it('keeps API selection independent of list filters', () => {
    cy.intercept('GET', '**/funding-groups', [
      {
        ...catalogue.groups[0],
        slug: 'intersect',
        name: 'Intersect',
        defaultCycle: '2025-cardano-budget',
        fundingModel: 'per-proposal',
        cycles: [
          {
            slug: '2025-cardano-budget',
            label: '2025-cardano-budget',
            state: 'closed',
          },
        ],
        filters: [],
        mechanism: { kind: 'drep-poll' },
      },
      {
        ...catalogue.groups[2],
        slug: 'cardano-builder-dao',
        name: 'Cardano Builder DAO',
        defaultCycle: 'round-1',
        fundingModel: 'lump-sum',
        cycles: [{ slug: 'round-1', label: 'Round 1', state: 'closed' }],
        filters: [],
        mechanism: { kind: 'dao-member-vote' },
      },
    ]);
    cy.intercept(
      'GET',
      '**/funding-groups/intersect/cycles/2025-cardano-budget',
      {
        group: catalogue.groups[0],
        cycle: { ...catalogue.cycles[0], slug: '2025-cardano-budget' },
      },
    );
    cy.intercept('GET', '**/actions-proposals?*', {
      fixture: 'cycle-proposal-list.json',
    });
    cy.intercept('GET', '**/actions-proposals/freshness?*', {
      final: true,
      stale: false,
    });
    cy.intercept(
      'GET',
      '**/funding-groups/intersect/cycles/2025-cardano-budget/summary',
      previewIntersect,
    ).as('summary');
    cy.visit(
      '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
    );
    cy.wait('@summary').its('request.url').should('not.contain', '?');
    const assertSummary = () => {
      cy.get('section[aria-labelledby]')
        .filter(':has(h2:contains("Cycle summary"))')
        .within(() => {
          cy.get('h3').should('have.length', 4);
          cy.contains('h3', 'Reached the chain')
            .closest('article')
            .should('contain.text', '39 of 194');
          cy.contains('h3', 'Governance outcome')
            .closest('article')
            .should('contain.text', '37 enacted, 2 not ratified, 0 in voting');
          cy.contains('h3', 'Awarded and distributed')
            .closest('article')
            .should('contain.text', '215,562,262.83')
            .and('contain.text', '270,531,507.00');
          cy.contains('h3', 'Returned to treasury')
            .closest('article')
            .should('contain.text', '23,063,600.00')
            .and('contain.text', '2 transactions');
          cy.contains('The figure could not be loaded.').should('not.exist');
        });
    };
    assertSummary();
    cy.get('input[name="search"]').type('hello');
    cy.contains('button', 'Apply search and filters').click();
    cy.location('search').should('contain', 'search=hello');
    assertSummary();
    cy.get('@summary.all').should('have.length', 1);
    cy.contains('h3', 'Reached the chain')
      .closest('article')
      .should('contain.text', '39');
  });
});
