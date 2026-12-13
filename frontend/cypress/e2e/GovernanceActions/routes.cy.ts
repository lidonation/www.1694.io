import 'cypress-axe';
import fixture from '../../fixtures/governance-action-route.json';
import en from '../../../messages/en.json';
const locales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const path = '/cardano-governance-actions';
const hash = 'ab'.repeat(32);
const { record, unknownId, unavailableId } = fixture;
const listQuery =
  '?q=Ada+%26+friends&type=info&status=ratified&sort=oldest&page=3';
// Generated pool voters provide enough matching results for a real second page.
const voteQuery = '?body=pools&vote=yes&q=Fixture&sort=newest&page=2';
function setup() {
  cy.intercept('**/auth/session', { statusCode: 401, body: {} });
  cy.intercept('**/epochs/latest/parameters', { epoch: 594 });
  cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
}
function visibleTrail() {
  return cy.get('main [data-action-frame] nav').filter(':visible');
}
describe('governance action route frames (#416)', () => {
  beforeEach(setup);
  it('serves every route under all locales and bare, preserving valid state and noindex', () => {
    for (const prefix of ['', ...locales.map((locale) => `/${locale}`)])
      for (const suffix of ['', `/${record.id}`, `/${record.id}/votes`]) {
        let query = '';
        if (!suffix) query = listQuery;
        else if (suffix.endsWith('/votes')) query = voteQuery;
        cy.request({
          url: `${prefix}${path}${suffix}${query}`,
          followRedirect: false,
        }).then(({ status, body, headers }) => {
          expect(status).to.equal(200);
          expect(body).to.contain('noindex');
          expect(headers.location).to.equal(undefined);
          if (prefix) {
            const doc = new DOMParser().parseFromString(body, 'text/html');
            expect(doc.querySelectorAll('main h1')).to.have.length(1);
            const canonical = new URL(
              doc.querySelector('link[rel="canonical"]')!.getAttribute('href')!,
            );
            expect(canonical.pathname).to.equal(`${prefix}${path}${suffix}`);
            if (query)
              expect([...canonical.searchParams]).to.deep.equal([
                ...new URLSearchParams(query),
              ]);
          }
        });
      }
  });
  it('redirects hash and encoded hash#index with GET/HEAD in one hop, retaining votes and query', () => {
    for (const prefix of ['', ...locales.map((locale) => `/${locale}`)])
      for (const locator of [hash, `${hash}%230`])
        for (const suffix of ['', '/votes'])
          for (const method of ['GET', 'HEAD']) {
            cy.request({
              method,
              url: `${prefix}${path}/${locator}${suffix}${voteQuery}`,
              followRedirect: false,
            }).then((response) => {
              expect(response.status).to.equal(308);
              const target = new URL(
                String(response.headers.location),
                Cypress.config('baseUrl')!,
              );
              expect(target.pathname).to.equal(
                `${prefix}${path}/${record.id}${suffix}`,
              );
              expect(target.search).to.equal(voteQuery);
              cy.request({ method, url: target.href, followRedirect: false })
                .its('status')
                .should('equal', 200);
            });
          }
  });
  it('returns actual 404s for malformed and unknown IDs, and 503 for unavailable records', () => {
    for (const prefix of ['', '/en', '/ja'])
      for (const suffix of ['', '/votes'])
        for (const [id, status] of [
          ['bad', 404],
          [unknownId, 404],
          [unavailableId, 503],
          [`${hash}%2365536`, 404],
        ] as const)
          for (const method of ['GET', 'HEAD']) {
            cy.request({
              method,
              url: `${prefix}${path}/${id}${suffix}`,
              followRedirect: false,
              failOnStatusCode: false,
            }).then((response) => {
              expect(response.status).to.equal(status);
              expect(response.headers['x-robots-tag']).to.contain('noindex');
              if (status === 503)
                expect(response.headers['retry-after']).to.equal('30');
              if (method === 'HEAD') expect(response.body).to.equal('');
              if (method === 'GET' && prefix) {
                const doc = new DOMParser().parseFromString(
                  response.body,
                  'text/html',
                );
                expect(doc.querySelectorAll('main h1')).to.have.length(1);
                expect(doc.querySelector('header')).not.to.equal(null);
                expect(doc.querySelector('footer')).not.to.equal(null);
                expect(doc.querySelector('title')?.textContent).not.to.equal(
                  '1694.io',
                );
              }
            });
          }
  });
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`shows responsive trails and uncut headings at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        for (const [suffix, title, trail] of [
          [
            '',
            en.governanceActionRoutes.listTitle,
            ['Home', 'Proposals', 'On chain'],
          ],
          [
            `/${record.id}`,
            record.title,
            width < 768
              ? ['On chain', 'Governance action']
              : ['Home', 'Proposals', 'On chain', record.title],
          ],
          [
            `/${record.id}/votes`,
            'Who voted',
            width < 768
              ? ['Governance action', 'Votes']
              : ['Home', 'Proposals', 'On chain', record.title, 'Votes'],
          ],
        ] as const) {
          cy.visit(`/en${path}${suffix}`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.document().then((doc) => doc.fonts.ready);
          cy.get('main [data-system-page="loading"]', {
            timeout: 15000,
          }).should('not.exist');
          cy.get('main h1').should('have.length', 1).and('have.text', title);
          cy.get('main [data-coming-later]').should('not.exist');
          visibleTrail()
            .should('have.length', 1)
            .within(() => {
              cy.get('li').then((items) =>
                expect(
                  [...items].map((item) =>
                    item.textContent?.replace(/^\//, ''),
                  ),
                ).to.deep.equal([...trail]),
              );
              cy.get('[aria-current="page"]').should('have.length', 1);
            });
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
          cy.injectAxe();
          cy.get('main').should(($main) => {
            for (const reveal of $main[0].querySelectorAll(
              '[data-content-reveal]',
            )) {
              expect(
                reveal.ownerDocument.defaultView!.getComputedStyle(reveal)
                  .opacity,
              ).to.equal('1');
            }
          });
          cy.checkA11y('main');
          cy.assertHeadingHierarchy();
          if (suffix === `/${record.id}/votes`) {
            visibleTrail()
              .find('a')
              .last()
              .should('have.attr', 'href', `/en${path}/${record.id}`)
              .focus()
              .should('have.focus');
          }
          let pageName = 'list';
          if (suffix.endsWith('votes')) pageName = 'votes';
          else if (suffix) pageName = 'action';
          cy.screenshot(`416-${pageName}-${width}-${theme}`);
        }
      });
  it('retains list and votes state through reload and back navigation', () => {
    cy.visit(`/en${path}${listQuery}`);
    cy.reload();
    cy.location('search').should('equal', listQuery);
    // Frames intentionally have no toolbar yet: ordinary same-origin navigation still restores the shared address state.
    cy.window().then((win) =>
      win.location.assign(`/en${path}/${record.id}/votes${voteQuery}`),
    );
    cy.location('search').should('equal', voteQuery);
    cy.reload();
    cy.location('search').should('equal', voteQuery);
    cy.go('back');
    cy.location('pathname').should('equal', `/en${path}`);
    cy.location('search').should('equal', listQuery);
  });
  it('lands an encoded locator at the CIP-129 browser address', () => {
    cy.visit(`/en${path}/${hash}%230/votes${voteQuery}`);
    cy.location('pathname').should('equal', `/en${path}/${record.id}/votes`);
    cy.location('search').should('equal', voteQuery);
  });
});
