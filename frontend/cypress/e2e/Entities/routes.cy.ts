const entityRoot = '/cardano-treasury-funded-entities';
const entityLocales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const entitySuffixes = [
  '',
  '/kijani-labs',
  '/kijani-labs/record',
  '/kijani-labs/edit',
  '/kijani-labs/wallets',
  '/kijani-labs/claim',
  '/kijani-labs/dispute',
];

describe('entity routing infrastructure (#501)', () => {
  for (const prefix of ['', ...entityLocales.map((locale) => `/${locale}`)]) {
    it(`${prefix || 'bare'}: permanent redirects preserve every path and query for GET and HEAD`, () => {
      for (const suffix of [
        ...entitySuffixes,
        '/unknown/deep/path',
        '/logo.svg',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          const query =
            '?q=Kijani%20%26%20friends&kind=company&profile=claimed&page=3&q=again';
          cy.request({
            method,
            url: `${prefix}/cardano-funded-entities${suffix}${query}`,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(308);
            const location = new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            );
            expect(location.pathname).to.equal(
              `${prefix}${entityRoot}${suffix}`,
            );
            expect([...location.searchParams]).to.deep.equal([
              ...new URLSearchParams(query),
            ]);
          });
        }
      }
    });
  }
  for (const locale of entityLocales) {
    it(`${locale}: every unbuilt page returns a noindex 404 rather than a placeholder`, () => {
      for (const suffix of [
        ...entitySuffixes.filter(Boolean),
        '/unknown/deep/path',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          cy.request({
            method,
            url: `/${locale}${entityRoot}${suffix}`,
            failOnStatusCode: false,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(404);
            if (method === 'GET') {
              const doc = new DOMParser().parseFromString(
                response.body,
                'text/html',
              );
              expect(
                doc
                  .querySelector('meta[name="robots"]')
                  ?.getAttribute('content'),
              ).to.contain('noindex');
              expect(
                doc.querySelector('[data-system-page="not-found"]'),
              ).not.to.equal(null);
            }
          });
        }
      }
    });
  }
  it('renders the shared site not-found page for an unbuilt entity page', () => {
    cy.visit(`/en${entityRoot}/kijani-labs/edit`, { failOnStatusCode: false });
    cy.get('[data-system-page="not-found"]').should('be.visible');
    cy.get('main h1')
      .should('have.length', 1)
      .and('contain.text', 'Page not found');
    cy.get('main').should('not.contain.text', 'Page to build later');
  });
});
