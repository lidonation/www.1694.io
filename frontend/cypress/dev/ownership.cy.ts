describe('ownership states', () => {
  for (const width of [375, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`keeps all six states readable at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
        cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
          epoch: 400,
        });
        cy.visit('/en/dev/ownership');
        cy.get('[data-ownership-ready="true"]').should('exist');
        cy.get('html').invoke('attr', 'data-theme', theme);
        cy.get('[data-ownership-state]').should('have.length', 6);
        for (const state of [
          'visitor',
          'checking',
          'not-owner',
          'unavailable',
        ]) {
          cy.get(`[data-ownership-state="${state}"]`).within(() => {
            cy.contains('a', /Claim profile|Edit profile|Write a note/).should(
              'not.exist',
            );
          });
        }
        cy.get('[data-ownership-state="not-owner"]').should(
          'contain.text',
          'switch to the account',
        );
        cy.get('[data-ownership-state="unavailable"]')
          .contains('button', 'Try again')
          .click();
        cy.get('[data-testid="retries"]').should(
          'have.text',
          'Retry requests: 1',
        );
        cy.get('[data-ownership-state]').each(($band) => {
          expect($band[0].scrollWidth).to.be.at.most($band[0].clientWidth);
        });
        cy.screenshot(`ownership-${width}-${theme}`, { capture: 'fullPage' });
        cy.contains('button', 'Open registration step').click();
        cy.get('[role="dialog"]')
          .should('contain.text', 'cannot be published until')
          .within(() => {
            cy.contains('a', 'Register as a DRep on GovTool').should(
              'have.attr',
              'target',
              '_blank',
            );
            cy.contains('button', 'Cancel').click();
          });
        cy.get('[role="dialog"]').should('not.exist');
        cy.contains('button', 'Open registration step').should('have.focus');
        cy.contains('button', 'Open registration step').click();
        cy.get('[role="dialog"]').contains('button', 'Continue').click();
        cy.get('[role="dialog"]').should('not.exist');
        cy.contains('button', 'Open registration step').click();
        cy.get('[role="dialog"]').screenshot(`registration-${width}-${theme}`);
        cy.focused().type('{esc}');
        cy.get('[role="dialog"]').should('not.exist');
      });
    }
  }
});
