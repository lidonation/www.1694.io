/// <reference types="cypress" />
import history from '../fixtures/drep-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import 'cypress-axe';

function visit(
  theme = 'light',
  query = 'from=599&to=671',
  mutate?: (data: typeof history) => void,
) {
  cy.intercept('GET', '**/api/**', { statusCode: 200, body: {} });
  cy.intercept('GET', '**/misc/metrics', {
    ...metrics,
    chainEpoch: 671,
    epoch: 671,
    updatedAt: new Date().toISOString(),
  });
  cy.intercept('GET', '**/api/analytics/dreps*', (req) => {
    const data = structuredClone(history);
    const url = new URL(req.url);
    data.period = {
      from: Number(url.searchParams.get('from') ?? 599),
      to: Number(url.searchParams.get('to') ?? 671),
    };
    mutate?.(data);
    req.reply(data);
  }).as('history');
  cy.visit(`/en/analytics/dreps?${query}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.wait('@history');
}
function fits(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
  cy.get('body').then(($body) => {
    $body.find('[data-chart-svg]').each((_, svg) => {
      const $svg = Cypress.$(svg);
      const bounds = $svg[0].getBoundingClientRect();
      expect(bounds.left).to.be.at.least(0);
      expect(bounds.right).to.be.at.most(width);
    });
  });
}
describe('DReps analytics', () => {
  it('reads the default period directly from history without depending on current metrics', () => {
    cy.viewport(1280, 1000);
    visit('light', '');
    cy.get('[data-chart-card]').should('have.length', 5);
    cy.get('[data-chart-svg]').should('have.length', 5);
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: five cards, bounded charts, linked action tables and keyboard readings`, () => {
        cy.viewport(width, 1000);
        visit(theme);
        cy.get('[data-chart-card]').should('have.length', 5);
        cy.get('[data-chart-svg]').should('have.length', 5);
        cy.get('#drep-concentration [data-chart-svg]')
          .should('have.attr', 'data-min', '0')
          .and('have.attr', 'data-max', '100');
        cy.get('#drep-addresses [data-unrecorded]').should('exist');
        cy.get('#drep-turnout [data-rolling-average]')
          .should('have.attr', 'd')
          .and('not.be.empty');
        cy.get('#drep-turnout [role="group"]').focus().type('{end}');
        cy.get('#drep-turnout [data-testid="chart-reading"]').should(
          'contain',
          'Average of the last 6 epochs',
        );
        cy.get('#drep-turnout [data-testid="chart-live"]')
          .invoke('text')
          .then((text) =>
            cy
              .get('#drep-turnout [data-testid="chart-reading"]')
              .should('have.text', text),
          );
        cy.get('#drep-turnout [role="group"]').type('{esc}');
        fits(width);
        cy.screenshot(`dreps-${theme}-${width}`, { capture: 'fullPage' });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('contain', 'view=table');
        cy.get('#drep-turnout').within(() => {
          cy.contains('Governance action').should('exist');
          cy.get('a[href*="/cardano-governance-actions/gov_action"]').should(
            'have.length.at.least',
            6,
          );
          cy.contains('button', /Show all/).click();
          cy.contains('0%').should('exist');
        });
        fits(width);
        cy.screenshot(`dreps-table-${theme}-${width}`, { capture: 'fullPage' });
      });
    }
  it('no-data recovery changes the address for every card without invented history', () => {
    cy.viewport(1280, 1000);
    visit('light', 'from=435&to=507');
    cy.contains('No data for these epochs').should('be.visible');
    cy.contains('button', 'Show from epoch 508').click();
    cy.location('search').should('contain', 'from=508');
    cy.wait('@history');
  });
  it('source failures are isolated and can be retried', () => {
    let failed = true;
    visit('dark', 'from=599&to=671', (data) => {
      if (failed) {
        data.concentration.status = 'unavailable';
        data.concentration.points = [];
      }
    });
    cy.get('#drep-concentration')
      .contains('This chart could not be loaded')
      .should('be.visible');
    cy.get('[data-chart-svg]').should('have.length', 4);
    cy.then(() => {
      failed = false;
    });
    cy.get('#drep-concentration').contains('button', 'Try again').click();
    cy.wait('@history');
    cy.get('[data-chart-svg]').should('have.length', 5);
  });
  it('the rendered tab has no detected accessibility violations', () => {
    cy.viewport(1280, 1000);
    visit();
    cy.injectAxe();
    cy.checkA11y('[data-analytics]', {
      rules: { 'color-contrast': { enabled: true } },
    });
  });
});
