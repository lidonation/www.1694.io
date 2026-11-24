export {};

for (const theme of ['light', 'dark'] as const) {
  for (const width of [375, 1280]) {
    it(`shows Ledger in ${theme} at ${width}px with install metadata`, () => {
      cy.viewport(width, 900);
      cy.visit('/en', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('header svg[aria-label="1694.io"]').should('be.visible');
      cy.get('header svg[aria-label="1694.io"] path')
        .first()
        .should(
          'have.css',
          'fill',
          theme === 'dark' ? 'rgb(238, 241, 248)' : 'rgb(11, 20, 48)',
        );
      cy.get('svg[aria-label="1694.io"]').should('have.length', 2);
      cy.get('svg[aria-label="1694.io"]')
        .last()
        .find('path')
        .first()
        .should('have.css', 'fill', 'rgb(238, 241, 248)');
      cy.get('head link[rel="manifest"]').should(
        'have.attr',
        'href',
        '/manifest.webmanifest',
      );
      cy.get('head link[rel="apple-touch-icon"]').should(
        'have.attr',
        'href',
        '/icons/1694-180.png',
      );
      cy.request('/manifest.webmanifest')
        .its('body')
        .should((body) => {
          expect(body.name).to.equal('1694.io');
          expect(
            body.icons.map((icon: { sizes: string }) => icon.sizes),
          ).to.deep.equal(['192x192', '512x512']);
        });
      cy.request('/favicon.ico').its('status').should('equal', 200);
    });
  }
}
