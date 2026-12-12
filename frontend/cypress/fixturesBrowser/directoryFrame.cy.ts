describe('Directory URL state and frame (#291)', () => {
  it('ignores old device preferences and leaves a bare URL bare', () => {
    cy.visit('/en/dreps/list', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          'drep_filters',
          JSON.stringify({ on_chain: 'inactive' }),
        );
        win.localStorage.setItem(
          'drep_sort',
          JSON.stringify({ sort: 'votes', order: 'asc' }),
        );
      },
    });
    cy.get('[data-directory-frame] h1').should('have.text', 'DReps');
    cy.get('#directory-result-count').should('contain.text', '1 DRep');
    cy.location('search').should('eq', '');
  });

  it('opens a complete shared URL and returns to that view from the overview', () => {
    const search =
      '?s=lovelace&page=2&sort=votes&order=asc&on_chain=inactive&include_retired=true&campaign=claimed&type=has_script';
    cy.visit(`/en/dreps/list${search}`);
    cy.get('#directory-result-count').should(
      'contain.text',
      '1 DRep matches “lovelace”',
    );
    cy.get('[data-test-id="drep-search-input"]').should(
      'have.value',
      'lovelace',
    );
    cy.location('search').should('eq', search);
    cy.contains('a', 'What is a DRep?').click();
    cy.location('pathname').should('eq', '/en/dreps');
    cy.go('back');
    cy.location('search').should('eq', search);
    cy.get('#directory-result-count').should(
      'contain.text',
      '1 DRep matches “lovelace”',
    );
  });

  for (const width of [375, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`keeps the ${width}px ${theme} frame inside the shared shell`, () => {
        cy.viewport(width, 900);
        cy.visit('/en/dreps/list', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('main [data-directory-frame] input[type="search"]')
          .filter(':visible')
          .should('have.length', 1);
        cy.get('main #directory-result-count').should('contain.text', '1 DRep');
        cy.get('main [data-directory-frame]')
          .filter(':visible')
          .should('have.length', 1)
          .then(($frame) => {
            const bounds = $frame[0].getBoundingClientRect();
            expect(bounds.left).to.be.at.least(0);
            expect(bounds.right).to.be.at.most(width);
          });
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1);
        });
        cy.get('main [data-directory-frame] > header a')
          .filter(':visible')
          .focus();
        cy.get('main [data-directory-frame] > header a')
          .filter(':visible')
          .should('have.focus');
        cy.screenshot(`directory-frame-${width}-${theme}`);
      });
    }
  }
});
