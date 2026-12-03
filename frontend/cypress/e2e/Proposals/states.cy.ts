import 'cypress-axe';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';
import summary from '../../../src/tests/fixtures/cycleSummary.preview-intersect.json';
import fixture from '../../fixtures/cycle-proposal-list.json';

describe('#382 proposal list recovery', () => {
  beforeEach(() => {
    const backend = Cypress.expose('backendUrl');
    const group = {
      ...catalogue.groups[0],
      cycles: [{ ...catalogue.cycles[0], hasRecords: true }],
      defaultCycle: catalogue.cycles[0].slug,
    };
    cy.intercept('GET', `${backend}/funding-groups`, [group]);
    cy.intercept('GET', `${backend}/funding-groups/*/cycles/*`, {
      group,
      cycle: catalogue.cycles[0],
    });
    cy.intercept(
      'GET',
      `${backend}/funding-groups/*/cycles/*/summary`,
      summary,
    );
    cy.intercept('GET', `${backend}/actions-proposals/freshness*`, {
      final: true,
      stale: false,
      readAt: '2026-11-19',
    });
  });
  for (const theme of ['light', 'dark'])
    it(`keeps the group and recovers a failed list in ${theme} theme`, () => {
      let failed = true;
      cy.intercept(
        { method: 'GET', pathname: '/actions-proposals' },
        (request) => {
          if (failed) request.reply({ statusCode: 503, body: {} });
          else request.reply(fixture);
        },
      ).as('list');
      cy.visit(
        '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
        {
          onBeforeLoad(win) {
            win.localStorage.setItem('theme', theme);
          },
        },
      );
      cy.wait('@list');
      cy.get('[role=alert]').contains('Proposals could not be loaded');
      cy.get('[data-slot=group-card]').should('be.visible');
      cy.get('[data-slot=proposal-cards] [data-proposal-card]').should(
        'not.exist',
      );
      cy.injectAxe();
      cy.get('html').invoke('attr', 'data-theme', theme);
      cy.checkA11y('[data-slot=proposal-cards]');
      cy.then(() => {
        failed = false;
      });
      cy.contains('button', 'Try again').click();
      cy.wait('@list');
      cy.get('[data-slot=proposal-cards] [data-proposal-card]').should(
        'have.length',
        fixture.data.length,
      );
      cy.contains('Proposals could not be loaded').should('not.exist');
    });

  it('keeps the previous page through a slow response, then focuses the new first card', () => {
    cy.intercept(
      { method: 'GET', pathname: '/actions-proposals' },
      (request) => {
        const page = Number(request.query.page) || 1;
        request.reply({
          delay: page === 2 ? 1000 : 0,
          body: {
            ...fixture,
            total: 24,
            last_page: 2,
            current_page: page,
            data: [
              {
                ...fixture.data[0],
                id: `page-${page}`,
                title: `Page ${page} proposal`,
              },
            ],
          },
        });
      },
    ).as('list');
    cy.visit(
      '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
    );
    cy.wait('@list');
    cy.get('[data-proposal-card] h3').should('have.text', 'Page 1 proposal');
    cy.get('[data-slot=proposal-pager]').contains('a', 'Next').click();
    cy.get('[data-proposal-card] h3').should('have.text', 'Page 1 proposal');
    cy.get('[role=status][aria-label="Proposal results"]').should(
      'contain',
      'Loading page 2',
    );
    cy.wait('@list');
    cy.get('[data-proposal-card] h3').should('have.text', 'Page 2 proposal');
    cy.focused().should(
      'have.attr',
      'aria-label',
      'View proposal: Page 2 proposal',
    );
    cy.location('search').should('include', 'page=2');
  });
});
