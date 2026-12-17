const action =
  '/en/cardano-governance-actions/gov_action1znt2fr0chyye50nj0cdld2dvdjg3xsdfvq0fr37n43uehlvfkqdsqjnuq3n';

describe('deployed frontend assets', () => {
  for (const path of ['/en', action]) {
    it(`loads scripts and opens the wallet menu on ${path}`, () => {
      const failedAssets: string[] = [];
      cy.intercept('GET', '**/_next/static/**/*.js', (req) => {
        req.continue((res) => {
          if (
            res.statusCode !== 200 ||
            !String(res.headers['content-type']).includes('javascript')
          ) {
            failedAssets.push(`${res.statusCode} ${req.url}`);
          }
        });
      });
      cy.viewport(1280, 900);
      cy.visit(path);
      cy.get('[data-testid=header-wallet-button]').should('be.visible').click();
      cy.get('[role=menu][aria-label=Wallet]').should('be.visible');
      cy.then(() =>
        expect(failedAssets, 'failed Next.js scripts').to.deep.equal([]),
      );
    });
  }
});
