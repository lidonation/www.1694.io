import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import zh from '../../../messages/zh.json';
import vi from '../../../messages/vi.json';

const catalogs = { en, de, ja, sw, zh, vi };
const control = (state: object) =>
  cy.request(
    'POST',
    (Cypress.expose('pulseFixtureUrl') as string | undefined) ??
      `${Cypress.expose('backendUrl')}/__pulse`,
    state,
  );
const geometry = (width: number) => {
  cy.document().then((doc) => {
    expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1);
    for (const selector of [
      '.pulse-page header h1',
      '.pulse-page header p',
      '.pulse-bar button',
      '.pulse-page [data-slot="toggle"]',
      '.pulse-figure-card h3',
    ]) {
      for (const el of doc.querySelectorAll<HTMLElement>(selector)) {
        if (!el.getClientRects().length) continue;
        expect(el.scrollWidth, el.textContent ?? selector).to.be.at.most(
          el.clientWidth + 1,
        );
        if (getComputedStyle(el).overflowY !== 'visible')
          expect(el.scrollHeight, el.textContent ?? selector).to.be.at.most(
            el.clientHeight + 1,
          );
      }
    }
    const buttons = [...doc.querySelectorAll<HTMLElement>('.pulse-bar button')];
    for (let i = 1; i < buttons.length; i++) {
      const a = buttons[i - 1].getBoundingClientRect();
      const b = buttons[i].getBoundingClientRect();
      expect(a.right <= b.left + 1 || a.bottom <= b.top + 1).to.eq(true);
    }
  });
};

for (const [locale, messages] of Object.entries(catalogs).filter(
  ([locale]) =>
    !Cypress.expose('pulseLocales') ||
    (Cypress.expose('pulseLocales') as string[]).includes(locale),
)) {
  const t = createTranslator({ locale, messages });
  describe(`${locale} Pulse localization (#552)`, () => {
    beforeEach(() => {
      if (!Cypress.expose('pulseFixtureUrl')) {
        const api = new URL(Cypress.expose('backendUrl') as string);
        expect(api.protocol).to.eq('http:');
        expect(['localhost', '127.0.0.1']).to.include(api.hostname);
        // Only the loopback fixture API may bypass the shared unstubbed-call guard.
        cy.intercept(
          {
            method: 'GET',
            hostname: api.hostname,
            port: Number(api.port),
            pathname: /^\/misc\/activity(?:\/.*)?$/,
          },
          (request) => request.continue(),
        );
      }
      control({ reset: true });
      cy.on('window:before:load', (win) =>
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, governanceActionView: 'govtool' }),
        ),
      );
    });
    for (const width of [375, 1280])
      it(`renders header, filters, bar, figures and contextual links at ${width}px`, () => {
        cy.viewport(width, 1000);
        cy.visit(`/${locale}/cardano-governance-pulse`);
        cy.get('[data-pulse-hydrated=true]').should('exist');
        cy.get('.pulse-page h1').should('have.text', messages.pulse.title);
        cy.contains('.pulse-page header', messages.pulse.description).should(
          'be.visible',
        );
        cy.contains('.pulse-bar button', messages.pulse.pause).should(
          'be.visible',
        );
        cy.contains('.pulse-bar button', messages.pulse.skip).should(
          'be.visible',
        );
        cy.contains(
          '.pulse-figure-card h3',
          messages.pulse.figuresDelegations,
        ).should('be.visible');
        cy.contains(
          '[data-pulse-figures]',
          t('pulse.figuresHeading', { epoch: 594 }),
        ).should('be.visible');
        cy.get('[data-entry-id="note:0"] a[aria-label]').should(
          'have.length.greaterThan',
          0,
        );
        cy.contains(
          '[data-entry-id="note:0"] a',
          messages.timeline.readNote,
        ).should(
          'have.attr',
          'aria-label',
          t('timeline.readNoteByName', {
            title: 'Governance note 0',
            author:
              'A DRep with a deliberately long name which wraps without hiding the entry or its time',
          }),
        );
        cy.document().then((doc) => doc.fonts.ready);
        geometry(width);
        if (locale === 'de' && width === 375) {
          cy.get('[data-filter-focus^="category-"]').then((chips) => {
            expect(
              new Set(
                [...chips].map((el) =>
                  Math.round(el.getBoundingClientRect().top),
                ),
              ).size,
            ).to.eq(2);
          });
          cy.get('.pulse-bar button').then((buttons) => {
            const pause = [...buttons].find(
              (b) => b.textContent === messages.pulse.pause,
            )!;
            const skip = [...buttons].find(
              (b) => b.textContent === messages.pulse.skip,
            )!;
            expect(skip.getBoundingClientRect().top).to.be.at.least(
              pause.getBoundingClientRect().bottom,
            );
          });
        }
        if (width === 375) {
          cy.contains('button', messages.pulse.moreFilters).click();
          cy.contains('label', messages.pulse.oneIdentity).should('be.visible');
          cy.get('.pulse-filter-panel input').should('be.visible');
          geometry(width);
        }
        cy.screenshot(`552-${locale}-${width}`, { capture: 'viewport' });
        // A type-filtered fixture contains votes, without translating source titles.
        cy.visit(`/${locale}/cardano-governance-pulse?type=info_action`);
        cy.get('[data-pulse-hydrated=true]').should('exist');
        cy.get('[data-entry-id="vote:0"]')
          .should('have.length', 1)
          .within(() => {
            const context = 'Improve the constitution';
            const external =
              t('governanceReference.withContext', {
                label: t('ui.viewExternalAction', { destination: 'GovTool' }),
                context,
              }) +
              ', ' +
              t('ui.opensInNewTab');
            cy.get('a[target="_blank"]').should(
              'have.attr',
              'aria-label',
              external,
            );
            cy.contains(
              'a',
              messages.governanceReference.rationaleAndTally,
            ).should(
              'have.attr',
              'aria-label',
              t('governanceReference.withContext', {
                label: messages.governanceReference.rationaleAndTally,
                context,
              }),
            );
          });
        geometry(width);
        if (locale === 'ja' || locale === 'zh')
          cy.get('.pulse-bar').should(($bar) => {
            const family = getComputedStyle($bar[0]).fontFamily;
            expect(family).to.match(/source[_ ]sans/i);
            expect(family.search(/source[_ ]sans/i)).to.be.lessThan(
              family.search(/noto[_ ]sans/i),
            );
          });
      });
    it('translates small-delegation expansion and figure failure at mobile width', () => {
      cy.viewport(375, 1000);
      control({ groupCount: 14, figuresError: true });
      cy.visit(`/${locale}/cardano-governance-pulse`);
      cy.get('[data-pulse-hydrated=true]').should('exist');
      cy.contains('[data-pulse-figures]', messages.pulse.figuresError).should(
        'be.visible',
      );
      cy.get(
        '[data-entry-id="delegation_group:2026-07-07"] button[aria-expanded]',
      ).focus();
      cy.then(async () => {
        for (const type of ['keyDown', 'keyUp'])
          await Cypress.automation('remote:debugger:protocol', {
            command: 'Input.dispatchKeyEvent',
            params: {
              type,
              key: 'Enter',
              code: 'Enter',
              windowsVirtualKeyCode: 13,
              text: type === 'keyDown' ? '\r' : undefined,
            },
          });
      });
      cy.get(
        '[data-entry-id="delegation_group:2026-07-07"] button[aria-expanded]',
      ).should('have.attr', 'aria-expanded', 'true');
      cy.contains('button', messages.pulse.moreDelegations).should(
        'be.visible',
      );
      cy.get('a[href*="stake_test_"]')
        .first()
        .should('have.attr', 'aria-label')
        .and(
          'contain',
          t('timeline.voterPageName', { address: 'stake_test_0' }),
        );
      geometry(375);
    });
  });
}
