import treasury from '../fixtures/treasury-analytics.json';
import dreps from '../fixtures/drep-analytics.json';
import actions from '../fixtures/governance-actions-analytics.json';
import bodies from '../fixtures/voting-bodies-analytics.json';
import delegation from '../fixtures/delegation-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import de from '../../messages/de.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import ja from '../../messages/ja.json';
import zh from '../../messages/zh.json';

const catalogs = { de, sw, vi, ja, zh };
const tabs = [
  { path: '', endpoint: 'treasury', fixture: treasury, cards: 9, from: 670 },
  { path: '/dreps', endpoint: 'dreps', fixture: dreps, cards: 5, from: 599 },
  {
    path: '/governance-actions',
    endpoint: 'governance-actions',
    fixture: actions,
    cards: 5,
    from: 599,
  },
  {
    path: '/voting-bodies',
    endpoint: 'voting-bodies',
    fixture: bodies,
    cards: 4,
    from: 599,
  },
  {
    path: '/delegation',
    endpoint: 'delegation',
    fixture: delegation,
    cards: 5,
    from: 599,
  },
];

function fits(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
  cy.get(
    '[data-analytics] h1, [data-analytics] h2, [data-analytics] h3, [data-analytics] button, [data-analytics] dt',
  )
    .filter(':visible')
    .each(($el) => {
      const el = $el[0];
      if (el.closest('.sr-only')) return;
      const bounds = el.getBoundingClientRect();
      expect(bounds.left, el.textContent ?? '').to.be.at.least(-1);
      expect(bounds.right, el.textContent ?? '').to.be.at.most(width + 1);
      if (el.textContent?.trim())
        expect(el.scrollWidth, el.textContent).to.be.at.most(
          el.clientWidth + 1,
        );
    });
}

describe('Analytics language reflow', () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    for (const tab of tabs) {
      for (const width of [375, 1280]) {
        it(`${locale} ${tab.endpoint} ${width}px: translated charts and tables`, () => {
          cy.viewport(width, 1000);
          cy.intercept('GET', '**/api/**', { body: {} });
          cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
            epoch: 671,
          });
          cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
          cy.intercept('GET', '**/misc/metrics', {
            ...metrics,
            epoch: 671,
            chainEpoch: 671,
            updatedAt: new Date().toISOString(),
          });
          const response = JSON.parse(
            JSON.stringify(tab.fixture),
            (key, value) =>
              key === 'updatedAt' || key === 'readAt'
                ? new Date().toISOString()
                : value,
          );
          response.period = { ...response.period, from: tab.from, to: 671 };
          response.network = 'preview';
          cy.intercept(
            {
              method: 'GET',
              pathname: new RegExp(`^/(?:api/)?analytics/${tab.endpoint}$`),
            },
            response,
          ).as('history');
          cy.visit(`/${locale}/analytics${tab.path}?from=${tab.from}&to=671`);
          cy.wait('@history');
          cy.get('html').should('have.attr', 'lang', locale);
          cy.get('[data-chart-card]').should('have.length', tab.cards);
          cy.get('[data-chart-svg]').should('exist');
          cy.get('[data-analytics]')
            .should('contain', catalog.analytics.intro)
            .and('not.contain', 'analytics.');
          cy.get('[data-chart-card]').each(($card) => {
            expect($card.text()).not.to.contain(
              'This chart could not be loaded',
            );
            expect($card.text()).not.to.contain('No data for these epochs');
          });
          fits(width);
          cy.screenshot(`${locale}-${tab.endpoint}-${width}-charts`, {
            capture: 'fullPage',
          });
          cy.contains('button', catalog.analytics.table).click();
          cy.location('search').should('include', 'view=table');
          cy.get('[data-chart-svg]').should('not.exist');
          cy.get('[data-chart-card]').should('have.length', tab.cards);
          fits(width);
          cy.screenshot(`${locale}-${tab.endpoint}-${width}-tables`, {
            capture: 'fullPage',
          });
        });
      }
    }
  }
});
