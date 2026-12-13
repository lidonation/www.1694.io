import 'cypress-axe';
import outlook from '../../fixtures/governance-outlook.json';

const analytics = '/en/analytics';
const period = () => cy.get('main button[aria-label^="Period:"]');

function openWithMetrics(path = analytics) {
  const api = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${api}/misc/metrics`, {
    ...outlook,
    epoch: 671,
    chainEpoch: 671,
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });
  cy.visit(path);
  period().should('not.be.disabled');
}

describe('Analytics frame', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/analytics/treasury*', {
      fixture: 'treasury-analytics.json',
    });
  });
  it('ships built analytics routes, with a localized breadcrumb, exact title and noindex', () => {
    cy.request(analytics).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include('<meta name="robots" content="noindex, follow"');
    });
    openWithMetrics();
    cy.title().should('eq', 'Treasury · Analytics · 1694.io');
    cy.get('meta[name="robots"]').should(
      'have.attr',
      'content',
      'noindex, follow',
    );
    cy.get('main h1').should('have.length', 1).and('have.text', 'Analytics');
    cy.get('main h2').first().should('have.text', 'Treasury');
    cy.get('main nav[aria-label="Breadcrumb"] [aria-current="page"]').should(
      'have.text',
      'Analytics',
    );
    cy.assertHeadingHierarchy();
    for (const tab of [
      'dreps',
      'governance-actions',
      'voting-bodies',
      'delegation',
    ]) {
      cy.request(`${analytics}/${tab}`).its('status').should('eq', 200);
    }
  });

  it('serves the frame and its breadcrumb in all six locales', () => {
    for (const locale of ['en', 'de', 'ja', 'sw', 'zh', 'vi']) {
      cy.visit(`/${locale}/analytics`);
      cy.get('html').should('have.attr', 'lang', locale);
      cy.get('main h1').should('not.be.empty');
      cy.get(`main nav a[href="/${locale}"]`).should('exist');
    }
  });

  for (const theme of ['light', 'dark']) {
    it(`reflows at the four frame widths in ${theme}`, () => {
      openWithMetrics();
      cy.window().then((win) => {
        win.document.documentElement.dataset.theme = theme;
      });
      for (const width of [375, 768, 1280, 1536]) {
        cy.viewport(width, 900);
        cy.document().should((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(
            doc.documentElement.clientWidth,
          );
        });
        const section = cy.contains('main button', 'Section: Treasury');
        const link = 'main a[aria-current="page"][href^="/en/analytics"]';
        if (width < 768) {
          section.should('be.visible');
          cy.get(link).should('not.be.visible');
        } else {
          section.should('not.be.visible');
          cy.get(link).should('be.visible');
        }
        period().should('be.visible');
        cy.contains('main button', 'Charts').should(
          'have.attr',
          'aria-pressed',
          'true',
        );
        cy.contains('main h2', 'About these figures').should(
          width === 1536 ? 'be.visible' : 'not.be.visible',
        );
        if (width === 375 || width === 1536)
          cy.screenshot(`analytics-${theme}-${width}`);
      }
    });
  }

  it('orders navigation and controls, validates custom epochs and returns focus on Escape', () => {
    cy.viewport(375, 900);
    openWithMetrics();
    cy.contains('main button', 'Section: Treasury').focus();
    cy.get('main').then(($main) => {
      if (
        $main
          .find('button')
          .toArray()
          .some((button) => button.textContent?.trim() === 'Check again')
      ) {
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().should('have.attr', 'aria-label').and('not.be.empty');
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.contains('main button', 'Check again').should('be.focused');
      }
    });
    cy.press(Cypress.Keyboard.Keys.TAB);
    period().should('be.focused').click();
    cy.contains('button', 'Last 73 epochs').should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.contains('button', 'Last 30 epochs').should('be.visible');
    cy.contains('button', 'Since governance began').should('be.visible');
    cy.contains('button', 'All epochs on record').should('be.visible');
    cy.contains('button', 'Choose epochs').click();
    cy.get('input[type="number"]').first().clear().type('660');
    cy.get('input[type="number"]').last().clear().type('650');
    cy.contains('button', 'Show these epochs').click();
    cy.contains('The first epoch must be before the last epoch.').should(
      'be.visible',
    );
    cy.get('input[type="number"]')
      .first()
      .should('have.attr', 'aria-invalid', 'true');
    cy.location('search').should('eq', '');
    cy.press(Cypress.Keyboard.Keys.ESC);
    period().should('be.focused');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.contains('main button', 'Charts').should('be.focused');
    period().click();
    cy.contains('button', 'Choose epochs').click();
    cy.get('input[type="number"]').first().clear().type('640');
    cy.get('input[type="number"]').last().clear().type('650');
    cy.contains('button', 'Show these epochs').click();
    cy.location('search').should('eq', '?from=640&to=650');
    period().should('contain.text', 'Epochs 640 to 650');
  });

  it('replaces a bad incoming address, adds period and view changes, and restores them on Back', () => {
    openWithMetrics(`${analytics}?from=abc&to=700&view=other`);
    cy.contains('main', 'from=abc').should('be.visible');
    cy.contains('main', 'view=other').should('be.visible');
    cy.location('search').should('eq', '');
    period().click();
    cy.contains('button', 'Last 30 epochs').click();
    cy.location('search').should('eq', '?from=642&to=671');
    cy.contains('main button', 'Tables').click();
    cy.location('search').should('eq', '?from=642&to=671&view=table');
    cy.reload();
    cy.contains('main button', 'Tables').should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.go('back');
    cy.location('search', { timeout: 10000 }).should('eq', '?from=642&to=671');
    cy.contains('main button', 'Charts', { timeout: 10000 }).should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.go('back');
    cy.location('search').should('eq', '');
    period().should('contain.text', 'Epochs 599 to 671');
  });
});

describe('Donations table accessibility', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/analytics/treasury*', {
      fixture: 'treasury-analytics.json',
    });
  });

  it('names every address copy button and exposes the donor evidence in Tables view', () => {
    openWithMetrics(`${analytics}?from=670&to=671&view=table`);
    cy.get('#treasury-donations [data-donor-line]:visible').should(
      'have.length',
      6,
    );
    cy.get(
      '#treasury-donations button[aria-label^="Copy address"]:visible',
    ).each(($button) => {
      expect($button.attr('aria-label')).to.match(/^Copy address addr_test/);
    });
    cy.injectAxe();
    cy.checkA11y('#treasury-donations');
  });
});
