import 'cypress-axe';
import outlook from '../../fixtures/governance-outlook.json';
import en from '../../../messages/en.json';
import ja from '../../../messages/ja.json';

for (const width of [375, 1280]) {
  for (const locale of ['en', 'ja']) {
    it(`formats live values and exact disclosure in ${locale} at ${width}px`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
      cy.intercept('GET', '**/misc/metrics', {
        ...outlook,
        updatedAt: new Date().toISOString(),
      });
      const timestamp = new Date(Date.now() - 3 * 86400000).toISOString();
      cy.intercept('GET', '**/misc/activity?*', {
        items: [
          {
            kind: 'delegation',
            id: 'formatting',
            cursor: 'one',
            time: 'one',
            timestamp,
            epoch: 640,
            amountAda: '2960000.123456',
            stakeAddress: 'stake1example',
            drep: null,
          },
        ],
        nextCursor: null,
        prevCursor: null,
        relocated: false,
        count: 1,
        updatedGroups: [],
        headCursor: null,
      });
      cy.visit(`/${locale}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({
              v: 1,
              theme: 'light',
              adaAmounts: 'short',
              dates: 'relative',
            }),
          );
        },
      });
      const exact = `₳\u00a0${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(2960000.123456)}`;
      const compact = `₳\u00a0${new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(2960000.123456)}`;
      cy.get('[data-home-activity] [role=img]')
        .filter((_i, el) => el.getAttribute('aria-label') === exact)
        .as('amount')
        .should('contain', compact);
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.get('@amount').focus();
      cy.get('[role=tooltip]:visible').should('contain', exact);
      cy.get('@amount').trigger('keydown', { key: 'Escape' });
      cy.get('[data-home-activity] time').should(
        'have.attr',
        'datetime',
        new Date(timestamp).toISOString(),
      );
      cy.get('[data-home-activity]').should(
        'contain',
        new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
          -3,
          'day',
        ),
      );
      cy.get('[data-home-activity] [aria-live=polite]').should('not.exist');
      cy.injectAxe();
      cy.checkA11y('[data-home-activity]');
      cy.get('[data-wallet-trigger]').click();
      cy.get('[data-preferences-entry]').filter(':visible').first().click();
      const preferences = (locale === 'ja' ? ja : en).preferences;
      cy.contains(
        '[role=dialog] [role=radio]',
        new RegExp(`^${Cypress._.escapeRegExp(preferences.choices.full)}$`),
      ).click();
      cy.contains('[role=dialog] button', preferences.done).click();
      cy.get('@amount').should('contain', exact);
      cy.get('[data-home-activity]').screenshot(
        `formatting-${locale}-${width}`,
      );
      cy.get('html').then(($html) =>
        expect($html[0].scrollWidth).to.be.at.most(width),
      );
    });
  }
}
