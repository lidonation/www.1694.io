const routes = ['/en', '/en/dreps', '/en/learn/cip-1694'];

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1280]) {
    describe(`decorative shell: ${theme}, ${width}px`, () => {
      for (const route of routes) {
        it(`uses compressed artwork without changing the shell at ${route}`, () => {
          cy.viewport(width, 844);
          cy.intercept(`${Cypress.expose('backendUrl')}/**`, {
            statusCode: 404,
            body: {},
          });
          cy.visit(route, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get('img[src^="/img/bg"]').should(($images) => {
            expect($images).to.have.length(2);
            for (const image of Array.from($images) as HTMLImageElement[]) {
              expect(image.complete && image.naturalWidth > 0).to.equal(true);
              expect(image.currentSrc).to.match(/\.(avif|webp)$/);
              expect(image.alt).to.equal('');
              expect(image.getBoundingClientRect().width).to.equal(
                Math.min(
                  image.ownerDocument.documentElement.clientWidth,
                  width < 768 ? 600 : Number(image.getAttribute('width')),
                ),
              );
            }
          });
          cy.window().should((win) => {
            expect(win.document.documentElement.scrollWidth).to.be.at.most(
              win.innerWidth,
            );
            expect(
              win.performance
                .getEntriesByType('resource')
                .map((entry) => entry.name)
                .filter((url) => /\/bg(orange|blue)\.png/.test(url)),
            ).to.deep.equal([]);
          });
        });
      }
    });
  }
}
