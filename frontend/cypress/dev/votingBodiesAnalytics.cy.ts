import response from '../fixtures/voting-bodies-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import type { AxeResults } from 'axe-core';
function fresh() {
  const r = structuredClone(response);
  for (const s of [r.votesByType, r.turnout, r.committee])
    s.updatedAt = new Date().toISOString();
  return r;
}
describe('Voting bodies analytics', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 671 });
    cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
    cy.intercept('GET', '**/misc/metrics', {
      ...metrics,
      epoch: 671,
      chainEpoch: 671,
      updatedAt: new Date().toISOString(),
    });
    cy.intercept(
      { method: 'GET', pathname: /^\/(?:api\/)?analytics\/voting-bodies$/ },
      fresh(),
    ).as('bodies');
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: all types, keyboard, chart and table reflow`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/analytics/voting-bodies?from=599&to=671', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.wait('@bodies');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('[data-chart-card]').should('have.length', 4);
        cy.get('[data-voting-type]').should('have.length', 7);
        cy.get('#bodies-votes').should('contain', 'voted on 2 of 6');
        cy.get('#bodies-turnout [role="group"][tabindex="0"]')
          .first()
          .focus()
          .type('{home}{end}');
        cy.get('#bodies-turnout [data-testid="chart-live"]')
          .first()
          .should('contain', 'parameter_change-5');
        cy.get('#bodies-seats [data-line]')
          .first()
          .invoke('attr', 'd')
          .should('include', 'H');
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`bodies-${width}-${theme}-charts`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('contain', 'view=table');
        cy.get('[data-chart-svg]').should('not.exist');
        cy.get('#bodies-turnout').should('contain', 'info_action-0');
        cy.get('#bodies-terms').should('contain', 'Example committee member');
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`bodies-${width}-${theme}-tables`, {
          capture: 'fullPage',
        });
      });
    }
  it('isolates pool failure, retries and retains committee cards', () => {
    const r = fresh();
    r.coverage.poolSnapshotsFromEpoch = null;
    cy.intercept(
      { method: 'GET', pathname: /^\/(?:api\/)?analytics\/voting-bodies$/ },
      r,
    ).as('partial');
    cy.visit('/en/analytics/voting-bodies?from=599&to=671');
    cy.wait('@partial');
    cy.get('#bodies-votes').should('contain', 'This chart could not be loaded');
    cy.get('#bodies-turnout').should(
      'contain',
      'This chart could not be loaded',
    );
    cy.get('#bodies-terms').should('contain', 'Example committee member');
    cy.get('#bodies-votes').contains('button', 'Try again').click();
    cy.wait('@partial');
  });
});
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
        // Keep every rule and violation; avoid constructing unused pass selectors.
        resultTypes: ['violations'],
      });
      expect(
        result.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ).to.deep.equal([]);
    }),
  );
}
