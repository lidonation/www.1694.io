for (const width of [375, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`fits and signs by keyboard at ${width}px in ${theme}`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/dev/role-signing');
      cy.contains('h1', 'Sign your votes').should('be.visible');
      cy.get('html').invoke('attr', 'data-theme', theme);
      cy.get('main').then(($main) => {
        expect($main[0].scrollWidth).to.be.at.most($main[0].clientWidth);
      });
      cy.contains('button', 'Send signed transactions').should('be.disabled');
      cy.get('main section').each(($section, index) => {
        cy.wrap($section).within(() => {
          cy.get('code').first().focus();
          for (const label of [
            'Transaction hash',
            'Recompute the hash',
            'Cardano Signer command',
          ]) {
            cy.focused().should('have.attr', 'aria-label', label);
            cy.press(Cypress.Keyboard.Keys.TAB);
            if (label === 'Transaction hash') {
              cy.focused().should(
                'contain.text',
                `Sample proposal ${index + 1}`,
              );
              cy.press(Cypress.Keyboard.Keys.TAB);
              cy.focused().should('contain.text', 'Download transaction file');
              cy.press(Cypress.Keyboard.Keys.TAB);
            }
          }
          cy.focused().type('a'.repeat(128));
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused().type('b'.repeat(64));
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused()
            .should('contain.text', 'Check signature')
            .type('{enter}');
          cy.contains('Signature verified').should('be.visible');
        });
        if (index === 0)
          cy.contains('button', 'Send signed transactions').should(
            'be.disabled',
          );
      });
      cy.contains('2 of 2 transactions signed').should('be.visible');
      cy.contains('button', 'Send signed transactions')
        .should('be.enabled')
        .click();
      cy.contains('Your transactions were sent.').should('be.visible');
    });
  }
}
