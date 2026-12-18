describe('ADA Handle layout stability', () => {
  for (const width of [320, 768, 1440]) {
    it(`keeps the Note card and following content still at ${width}px`, () => {
      let release: (() => void) | undefined;
      cy.viewport(width, 900);
      cy.intercept('POST', '**/handles/lookup', (request) => {
        return new Cypress.Promise<void>((resolve) => {
          release = () => {
            const id = request.body.addresses[0] as string;
            expect(id).to.match(/^drep1[0-9a-z]{53}$/);
            request.reply({
              results: {
                [id]: {
                  handle: 'abcdefghijkl@abcdefghijklmno',
                  kind: 'drep',
                  checkedAt: '2026-12-18T12:00:00Z',
                },
              },
              pending: [],
            });
            resolve();
          };
        });
      }).as('handles');
      cy.visit('/en/dev/handle-layout');
      cy.get('[data-handle-slot]').should('exist').and('be.empty');
      cy.get('article').then(($article) => {
        const before = $article[0].getBoundingClientRect().toJSON();
        cy.get('[data-after]').then(($after) => {
          const afterBefore = $after[0].getBoundingClientRect().toJSON();
          cy.wrap(null)
            .should(() => expect(release).to.be.a('function'))
            .then(() => release!());
          cy.wait('@handles');
          cy.contains('ADA Handle $abcdefghijkl@abcdefghijklmno').should(
            'exist',
          );
          cy.get(
            '[title="$abcdefghijkl@abcdefghijklmno"] [aria-hidden="true"]',
          ).then(($text) => {
            const clip = $text[0].getBoundingClientRect();
            const suffix = $text[0].lastElementChild!.getBoundingClientRect();
            expect(suffix.right).to.be.at.most(clip.right + 0.5);
          });
          cy.get('article').then(($next) =>
            expect($next[0].getBoundingClientRect().toJSON()).to.deep.equal(
              before,
            ),
          );
          cy.get('[data-after]').then(($next) =>
            expect($next[0].getBoundingClientRect().toJSON()).to.deep.equal(
              afterBefore,
            ),
          );
          cy.document().then((doc) =>
            expect(doc.documentElement.scrollWidth).to.be.at.most(width),
          );
        });
      });
    });
  }
});
