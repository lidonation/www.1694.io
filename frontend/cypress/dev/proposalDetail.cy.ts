import 'cypress-axe';

describe('Proposal content reflow and named states (#383)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
      epoch: 400,
      gov_action_lifetime: 6,
    });
    cy.intercept('GET', '**/misc/epochs/first', {
      no: 1,
      start_time: '2022-10-25T00:00:00Z',
    });
  });
  for (const width of [320, 768, 1024, 1536])
    for (const theme of ['light', 'dark']) {
      it(`long text, table and state recovery at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/dev/proposal-detail', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('article[data-proposal-state] h1').should(
          'contain',
          'A long source title',
        );
        cy.get('article[data-proposal-state]').then(($article) =>
          expect($article[0].scrollWidth).to.be.at.most(
            $article[0].clientWidth,
          ),
        );
        cy.get('#problem').should('contain.text', 'addr1' + 'x'.repeat(120));
        cy.get('[data-slot="decision-stack"]').then(($stack) => {
          cy.get('[data-slot="proposal-body"]').then(($body) => {
            const stack = $stack[0].getBoundingClientRect(),
              body = $body[0].getBoundingClientRect();
            expect(
              width < 1024
                ? stack.bottom <= body.top
                : stack.left >= body.right,
            ).to.equal(true);
          });
        });
        cy.get('#costs [role="region"]')
          .focus()
          .should('have.attr', 'tabindex', '0');
        cy.injectAxe();
        cy.checkA11y('article[data-proposal-state]');
        for (const state of [
          'loading',
          'failed',
          'not-found',
          'no-poll',
          'closed',
        ]) {
          cy.contains('button', new RegExp(`^${state}$`)).click();
          cy.checkA11y('article[data-proposal-state]');
        }
        cy.contains('This cycle is closed').should('be.visible');
        cy.contains('Data may be stale').should('not.exist');
        cy.contains('Response integration slot').should('not.exist');
        if (width === 1536)
          cy.screenshot(`proposal-closed-${theme}`, { capture: 'viewport' });
      });
    }
});
