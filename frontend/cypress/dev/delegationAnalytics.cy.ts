import { delegationAnalyticsResponse } from '../../src/components/analytics/delegationAnalytics.types';
import response from '../fixtures/delegation-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import type { AxeResults } from 'axe-core';
function fresh() {
  const r = structuredClone(response);
  for (const s of [r.stakedAda, r.changes, r.delegators, r.sizes])
    s.updatedAt = new Date().toISOString();
  return r;
}
describe('Delegation analytics', () => {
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
      { method: 'GET', pathname: /^\/(?:api\/)?analytics\/delegation$/ },
      fresh(),
    ).as('delegation');
  });
  for (const width of [375, 768, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: five cards, keyboard, chart and table reflow`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/analytics/delegation?from=599&to=671', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.wait('@delegation');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('[data-chart-card]').should('have.length', 5);
        cy.get('[data-size-band]').should('have.length', 5);
        cy.get('#delegation-changes [data-chart-svg]').should('have.length', 2);
        cy.get('#delegation-delegators [role="group"][tabindex="0"]')
          .focus()
          .type('{home}{end}');
        cy.get('#delegation-delegators [data-testid="chart-live"]').should(
          'contain',
          '172',
        );
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        if (width === 375) {
          cy.get('#delegation-changes [data-chart-bar]').should(
            'have.length',
            78,
          );
          cy.get('#delegation-changes [data-chart-bar]').each(($r) => {
            const y = Number($r.attr('y')),
              h = Number($r.attr('height'));
            expect(y).to.be.at.least(0);
            expect(y + h).to.be.at.most(256);
          });
        }
        cy.get('[data-size-band]')
          .first()
          .children('div')
          .then(($row) => {
            const children = [...$row[0].children].map((el) =>
              el.getBoundingClientRect(),
            );
            if ($row[0].getBoundingClientRect().width >= 440)
              expect(children[0].top).to.equal(children[1].top);
            else expect(children[1].top).to.be.greaterThan(children[0].top);
          });
        checkAxe();
        cy.screenshot(`delegation-${width}-${theme}-charts`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('contain', 'view=table');
        cy.get('[data-chart-svg]').should('not.exist');
        cy.get('#delegation-changes [data-chart-data-table]').should(
          'have.length',
          2,
        );
        cy.get('#delegation-sizes').should('contain', 'Under 500');
        cy.get('body').then(($b) =>
          expect($b[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`delegation-${width}-${theme}-tables`, {
          capture: 'fullPage',
        });
      });
    }
  it('partial movements keep known series and exact readable tables on a phone', () => {
    cy.viewport(375, 1000);
    const r = delegationAnalyticsResponse.parse(fresh());
    r.changes.status = 'partial';
    for (const point of r.changes.points) point.first.addresses = null;
    r.changes.points.at(-1)!.changed.lovelace = '45000000000123456';
    cy.intercept(
      { method: 'GET', pathname: /^\/(?:api\/)?analytics\/delegation$/ },
      r,
    ).as('partialMovements');
    cy.visit('/en/analytics/delegation?from=599&to=671');
    cy.wait('@partialMovements');
    cy.get('#delegation-changes [data-chart-svg]').should('have.length', 2);
    cy.contains('button', 'Tables').click();
    cy.get('#delegation-changes [data-chart-data-table]').should(
      'have.length',
      2,
    );
    cy.get('#delegation-changes [data-chart-data-table]')
      .last()
      .should(($table) => {
        expect($table.text().replace(/\s/g, ' ')).to.contain(
          '₳ 45,000,000,000.123456',
        );
        expect($table.text()).to.contain('Ended');
      });
    cy.get('body').then(($body) =>
      expect($body[0].scrollWidth).to.be.at.most(375),
    );
    checkAxe();
  });
  it('staked source failure isolates the first card and retry works', () => {
    const r = fresh();
    r.stakedAda.status = 'unavailable';
    r.stakedAda.points = [];
    cy.intercept(
      { method: 'GET', pathname: /^\/(?:api\/)?analytics\/delegation$/ },
      r,
    ).as('partial');
    cy.visit('/en/analytics/delegation?from=599&to=671');
    cy.wait('@partial');
    cy.get('#delegation-staked').should(
      'contain',
      'This chart could not be loaded',
    );
    cy.get('#delegation-changes [data-chart-svg]').should('have.length', 2);
    cy.get('#delegation-staked').contains('button', 'Try again').click();
    cy.wait('@partial');
  });
});
function checkAxe() {
  cy.readFile('node_modules/axe-core/axe.min.js').then((source) => {
    cy.window().then(async (win) => {
      const script = win.document.createElement('script');
      script.textContent = source;
      win.document.head.append(script);
      const results: AxeResults = await (
        win as typeof win & {
          axe: {
            run: (element: Element, options: object) => Promise<AxeResults>;
          };
        }
      ).axe.run(win.document.querySelector('#analytics-charts')!, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        },
      });
      expect(
        results.violations.map(
          (v) =>
            `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        ),
      ).to.deep.equal([]);
    });
  });
}
