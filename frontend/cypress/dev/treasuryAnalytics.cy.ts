import response from '../fixtures/treasury-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import type { AxeResults } from 'axe-core';

describe('Treasury analytics', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 671 });
    cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
    cy.intercept('GET', '**/misc/metrics', {
      ...metrics,
      epoch: 671,
      chainEpoch: 671,
      updatedAt: new Date().toISOString(),
    });
    cy.intercept('GET', '**/analytics/treasury?*', response).as('treasury');
  });
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: nine cards, charts and mobile tables reflow`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/analytics?from=670&to=671', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.wait('@treasury').its('request.url').should('include', 'from=670');
        cy.get('[data-chart-card]').should('have.length', 9);
        cy.get('#treasury-flow [data-chart-svg]').should('have.length', 2);
        cy.get('#treasury-withdrawals [data-line]')
          .invoke('attr', 'd')
          .should('include', 'H');
        cy.get('body').then(($body) =>
          expect($body[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`treasury-${width}-${theme}-charts`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('include', 'view=table');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('[data-chart-svg]').should('not.exist');
        cy.get('#treasury-donations')
          .find('td, dd')
          .filter(':visible')
          .should('contain', 'Deposit not returned');
        cy.get('#treasury-groups a').should(
          'have.attr',
          'href',
          '/en/cardano-mbos-groups/intersect',
        );
        cy.get('body').then(($body) =>
          expect($body[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`treasury-${width}-${theme}-tables`, {
          capture: 'fullPage',
        });
      });
    }
  }
  it('a failed source leaves independent cards and figures available', () => {
    cy.intercept('GET', '**/analytics/treasury?*', {
      ...response,
      pots: { ...response.pots, status: 'unavailable', data: null },
    }).as('partial');
    cy.visit('/en/analytics?from=670&to=671');
    cy.wait('@partial');
    cy.get('[data-chart-card]').should('have.length', 9);
    cy.get('#treasury-balance').contains('This chart could not be loaded');
    cy.get('#treasury-donations [data-chart-svg]').should('exist');
    cy.get('[aria-labelledby=analytics-figures]').should('contain', '—');
  });
});

function checkAxe() {
  cy.readFile('node_modules/axe-core/axe.min.js').then((source) => {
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
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21aa'],
        },
      });
      expect(
        result.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target),
          })),
      ).to.deep.equal([]);
    });
  });
}
