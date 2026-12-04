import response from '../fixtures/governance-actions-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import type { AxeResults } from 'axe-core';

describe('Governance actions analytics', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 671 });
    cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
    cy.intercept('GET', '**/misc/metrics', {
      ...metrics,
      epoch: 671,
      chainEpoch: 671,
      updatedAt: new Date().toISOString(),
    });
    cy.intercept('GET', '**/api/analytics/governance-actions?*', fresh()).as(
      'actions',
    );
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: chart reading, all types and container-sized tables`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/analytics/governance-actions?from=599&to=671', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.wait('@actions');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('[data-chart-card]').should('have.length', 5);
        cy.get('[data-row-series]').should('have.length', 7);
        cy.get('[data-kind="row-bars"]').should(
          'have.attr',
          'data-scale-max',
          width === 375 ? '3' : '1',
        );
        cy.get('#actions-submitted [role="group"][tabindex="0"]')
          .focus()
          .type('{home}{rightarrow}');
        cy.get('#actions-submitted [data-testid="chart-live"]')
          .should('contain', 'Treasury withdrawal: 1')
          .and('contain', 'Parameter change: 1')
          .and('not.contain', 'Info action');
        cy.get('#actions-submitted [data-reading-line]').should(
          'have.length',
          1,
        );
        cy.get('#actions-timing').should('contain', 'Cannot be enacted');
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`actions-${width}-${theme}-charts`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('contain', 'view=table');
        cy.get('[data-chart-svg]').should('not.exist');
        cy.get('#actions-outcomes').should('contain', 'Total submitted');
        cy.get('#actions-outcomes [data-chart-data-table]').then(($table) => {
          expect($table.attr('data-layout')).to.equal(
            $table.width()! < 640 ? 'blocks' : 'table',
          );
        });
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`actions-${width}-${theme}-tables`, {
          capture: 'fullPage',
        });
        cy.go('back');
        cy.get('[data-row-series]').should('have.length', 7);
      });
    }
  it('isolates deposit failure and exposes a retry', () => {
    const f = fresh();
    f.depositsLocked.status = 'unavailable';
    f.depositsLocked.data = null;
    cy.intercept('GET', '**/api/analytics/governance-actions?*', f).as(
      'partial',
    );
    cy.visit('/en/analytics/governance-actions?from=599&to=671');
    cy.wait('@partial');
    cy.get('#actions-deposits').should(
      'contain',
      'This chart could not be loaded',
    );
    cy.get('#actions-submitted [data-row-series]').should('have.length', 7);
    cy.get('#actions-outcomes').should('contain', '2 enacted');
    cy.get('#actions-deposits').contains('button', 'Try again').click();
    cy.wait('@partial');
  });
  it('never draws stale bars past the proposals receipt', () => {
    const f = fresh();
    f.actions.source.latestEpoch = 608;
    f.actions.source.readAt = '2020-01-01T00:00:00Z';
    f.actions.data.throughEpoch = 608;
    cy.intercept('GET', '**/api/analytics/governance-actions?*', f).as('stale');
    cy.visit('/en/analytics/governance-actions?from=599&to=671');
    cy.wait('@stale');
    cy.get('#actions-outcomes').should('contain', 'Outcomes as at epoch 608');
    cy.get('#actions-submitted [role="group"][tabindex="0"]')
      .focus()
      .type('{end}');
    cy.get('#actions-submitted [data-testid="chart-live"]').should(
      'contain',
      'Epoch 608',
    );
    cy.get('#actions-submitted').should('contain', 'Figures end at epoch 608');
  });
});
function fresh() {
  const f = structuredClone(response);
  f.actions.source.readAt = new Date().toISOString();
  f.depositsLocked.source.readAt = new Date().toISOString();
  return f;
}
function checkAxe() {
  cy.readFile('node_modules/axe-core/axe.min.js').then((source) =>
    cy.window().then(async (win) => {
      const script = win.document.createElement('script');
      script.textContent = source;
      win.document.head.append(script);
      const result = await (
        win as typeof win & {
          axe: {
            run: (element: Element, options: unknown) => Promise<AxeResults>;
          };
        }
      ).axe.run(win.document.querySelector('[data-analytics]')!, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      expect(
        result.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).to.deep.equal([]);
    }),
  );
}
