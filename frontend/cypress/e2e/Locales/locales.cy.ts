import { locales } from '../../../src/constants/locales';

describe('cookie-free locale routing', () => {
  beforeEach(() => {
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.intercept('https://raw.githubusercontent.com/**', {
      body: '# CIP-1694',
    });
    cy.intercept('https://api.github.com/**', { body: [] });
  });

  for (const locale of locales.variants) {
    it(`serves /${locale} with the matching document language, regardless of local preference`, () => {
      cy.visit(`/${locale}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, language: 'de' }),
          );
        },
      });
      cy.get('html').should('have.attr', 'lang', locale);
      cy.location('pathname').should('equal', `/${locale}`);
      cy.getCookies().should('be.empty');
    });
  }

  it('chooses stored language before browser language and preserves query and hash', () => {
    cy.visit('/dreps?tab=votes#recent', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, language: 'sw' }),
        );
        Object.defineProperty(win.navigator, 'language', { value: 'de-DE' });
      },
    });
    cy.location('pathname').should('equal', '/sw/dreps');
    cy.location('search').should('equal', '?tab=votes');
    cy.location('hash').should('equal', '#recent');
    cy.get('html').should('have.attr', 'lang', 'sw');
    cy.getCookies().should('be.empty');
  });

  it('uses a supported browser default with blocked storage and sets no language cookie', () => {
    cy.visit('/dreps', {
      onBeforeLoad(win) {
        Object.defineProperty(win.navigator, 'language', { value: 'ja-JP' });
        Object.defineProperty(win, 'localStorage', {
          get() {
            throw new Error('Storage denied');
          },
        });
      },
    });
    cy.location('pathname').should('equal', '/ja/dreps');
    cy.get('html').should('have.attr', 'lang', 'ja');
    cy.getCookies().should('be.empty');
  });

  it('uses English for an unsupported browser default', () => {
    cy.visit('/dreps', {
      onBeforeLoad(win) {
        Object.defineProperty(win.navigator, 'language', { value: 'fr-FR' });
      },
    });
    cy.location('pathname').should('equal', '/en/dreps');
    cy.getCookies().should('be.empty');
  });

  it('does not read or write a language cookie on HTTP responses', () => {
    cy.request('/sw').then((response) => {
      expect(response.headers['set-cookie']).to.be.undefined;
      expect(response.body).to.include('lang="sw"');
    });
  });

  it('names the English page as canonical in GET/HEAD chooser responses and real missing-path statuses', () => {
    for (const method of ['GET', 'HEAD']) {
      for (const url of [
        '/',
        '/dreps?search=a%26b&sort=name',
        '/learn/cip-1694',
      ]) {
        cy.request({
          method,
          url,
          headers: { Cookie: 'NEXT_LOCALE=sw', 'Accept-Language': 'ja-JP' },
        }).then((response) => {
          expect(response.status).to.equal(200);
          expect(response.headers['x-robots-tag']).to.be.undefined;
          expect(response.headers['cache-control']).to.equal(
            'private, no-store',
          );
          expect(response.headers['set-cookie']).to.be.undefined;
          expect(response.headers.location).to.be.undefined;
          if (method === 'HEAD') expect(response.body).to.equal('');
          else {
            expect(response.body).to.match(
              /<link rel="canonical" href="https:\/\/[^/"]+\/en[^"?]*">/,
            );
            expect(response.body).not.to.include('noindex');
            expect(response.body).to.include('href="/en/');
          }
        });
      }
      for (const url of [
        '/release-audit-does-not-exist?x=1',
        '/enough',
        '/fr/dreps',
        '/dreps/invalid-id',
        '/dreps/list/extra',
        '/dev/components',
      ]) {
        cy.request({
          method,
          url,
          failOnStatusCode: false,
          followRedirect: false,
        }).then((response) => {
          expect(response.status).to.equal(404);
          expect(response.headers['x-robots-tag']).to.include('noindex');
          expect(response.headers.location).to.be.undefined;
          expect(response.body).not.to.include('<script>');
        });
      }
    }
  });

  it('keeps a missing bare route on its real 404 instead of bootstrapping elsewhere', () => {
    cy.visit('/release-audit-does-not-exist', { failOnStatusCode: false });
    cy.location('pathname').should('equal', '/release-audit-does-not-exist');
    cy.get('h1').should('have.text', 'Page not found');
    cy.get('main a').should('have.attr', 'href', '/en/');
    cy.getCookies().should('be.empty');
  });
});
