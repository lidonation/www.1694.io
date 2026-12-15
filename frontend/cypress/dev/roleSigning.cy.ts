for (const width of [375, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`fits, tabs to verification, and signs at ${width}px in ${theme}`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/dev/role-signing');
      cy.contains('h1', 'Sign your votes').should('be.visible');
      cy.get('html').invoke('attr', 'data-theme', theme);
      cy.get('main#content').then(($main) => {
        expect($main[0].scrollWidth).to.be.at.most($main[0].clientWidth);
      });
      cy.contains('button', 'Send signed transactions').should('be.disabled');
      cy.get('main section').each(($section, index) => {
        cy.wrap($section).within(() => {
          for (const label of ['Transaction hash', 'Recompute the hash'])
            cy.contains('span', label).next('code').should('be.visible');
          cy.get(
            '[role=region][aria-label="Command for cardano-signer"]',
          ).should('be.visible');
          cy.contains('a', `Sample proposal ${index + 1}`).focus();
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused().should('contain.text', 'Download transaction file');
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused().should(
            'have.attr',
            'aria-label',
            'Command for cardano-signer',
          );
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused().should('contain.text', 'Copy command');
          cy.press(Cypress.Keyboard.Keys.TAB);
          const proof = JSON.stringify({
            signature: 'a'.repeat(128),
            publicKey: 'b'.repeat(64),
          });
          cy.focused().should('match', 'textarea').type(proof, {
            parseSpecialCharSequences: false,
            delay: 0,
          });
          cy.focused().should('have.value', proof);
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused()
            .should('contain.text', 'Check signature')
            .and('be.enabled');
          cy.focused().click();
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
