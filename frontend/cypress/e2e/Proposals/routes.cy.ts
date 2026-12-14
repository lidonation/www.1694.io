import 'cypress-axe';
import english from '../../../messages/en.json';

const locales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const query =
  '?search=Amaru%20%26%20friends&page=2&categories=a,b&committees=c&sort=budget&order=asc&categories=again';
const directories = [['cardano-mbos-groups', 'mbos']] as const;

describe('proposal route migration (#374)', () => {
  beforeEach(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
      enabled: true,
      mode: 'error',
    });
  });
  it('serves one-hop permanent GET/HEAD redirects and direct canonical destinations in every locale and bare', () => {
    for (const prefix of ['', ...locales.map((locale) => `/${locale}`)]) {
      for (const suffix of ['', '/20']) {
        for (const method of ['GET', 'HEAD']) {
          cy.request({
            method,
            url: `${prefix}/proposals${suffix}${query}`,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(308);
            const location = new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            );
            expect(location.pathname).to.equal(
              `${prefix}/cardano-governance-proposals${suffix}`,
            );
            const byKey = ([a]: [string, string], [b]: [string, string]) =>
              a.localeCompare(b);
            expect([...location.searchParams].sort(byKey)).to.deep.equal(
              [...new URLSearchParams(query)].sort(byKey),
            );
            cy.request({
              method,
              url: location.href,
              followRedirect: false,
            }).then((destination) => {
              expect(destination.status).to.equal(200);
              expect(destination.headers.location).to.equal(undefined);
              if (method === 'GET' && prefix) {
                const doc = new DOMParser().parseFromString(
                  destination.body,
                  'text/html',
                );
                const canonical = new URL(
                  doc
                    .querySelector('link[rel="canonical"]')!
                    .getAttribute('href')!,
                );
                expect(canonical.origin).to.equal('https://www.1694.io');
                expect(canonical.pathname).to.equal(location.pathname);
                expect(canonical.searchParams.get('page')).to.equal(
                  suffix ? null : '2',
                );
                expect(canonical.searchParams.get('search')).to.equal(
                  suffix ? null : 'Amaru & friends',
                );
              }
            });
          });
        }
      }
    }
  });

  it('keeps unavailable directories noindex in six locales and preserves real 404s', () => {
    for (const [path] of directories) {
      for (const prefix of ['', ...locales.map((locale) => `/${locale}`)]) {
        cy.request({ url: `${prefix}/${path}`, followRedirect: false }).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.contain('noindex');
          },
        );
      }
    }
    for (const path of [
      '/en/cardano-governance-actions/unknown',
      '/cardano-governance-actions/unknown',
      '/en/proposals/20/unknown',
      '/unknown-route',
    ]) {
      cy.request({ url: path, failOnStatusCode: false, followRedirect: false })
        .its('status')
        .should('equal', 404);
    }
  });

  for (const [path, key] of directories) {
    for (const width of [375, 1280]) {
      for (const theme of ['light', 'dark']) {
        it(`${path}: honest unavailable directory and usable home action at ${width}px in ${theme}`, () => {
          cy.viewport(width, 900);
          cy.visit(`/en/${path}`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.document().then((doc) => doc.fonts.ready);
          cy.title().should('equal', `${english.shell[key]} · 1694.io`);
          cy.get('main h1')
            .should('have.length', 1)
            .and('have.text', english.shell[key]);
          cy.get('main h2,main h3,main h4,main h5,main h6').then(
            ($headings) => {
              expect(
                [...$headings].map((heading) => heading.textContent),
              ).to.deep.equal([
                english.mboRoutes.filters,
                english.mboDirectory.results,
                english.mboRoutes.failed,
              ]);
            },
          );
          cy.get('main').should('contain.text', english.mboDirectory.lead);
          cy.get('main').should('contain.text', english.mboRoutes.failedBody);
          cy.contains('main button', english.mboRoutes.retry).should(
            'be.enabled',
          );
          cy.get('main a')
            .contains(english.shell.home)
            .should('have.attr', 'href', '/en')
            .focus()
            .should('have.focus');
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.injectAxe();
          cy.checkA11y('main');
          cy.screenshot(`374-${path}-${width}-${theme}`);
        });
      }
    }
  }
});
