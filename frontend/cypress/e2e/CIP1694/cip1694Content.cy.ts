describe('CIP-1694 source and historical conversation', () => {
  it('keeps the full source document separate from the closed discussion archive', () => {
    cy.visit('/en/learn/cip-1694');
    cy.get('.cip-reader h1')
      .should('have.length', 1)
      .and('have.text', 'CIP-1694');
    cy.get('.cip-markdown #abstract').should('be.visible');
    cy.get('.cip-markdown').should(
      'contain.text',
      "We propose a revision of Cardano's on-chain governance system",
    );
    cy.get('.cip-markdown #the-cardano-constitution').should('be.visible');
    cy.get('.cip-markdown').should(
      'contain.text',
      "Cardano's shared values and guiding principles",
    );
    cy.get('.cip-markdown table').should('have.length.at.least', 1);
    cy.get('.cip-history')
      .should('contain.text', 'Closed')
      .and('contain.text', '303 conversation comments')
      .and('contain.text', '450 review comments');
    cy.get('.cip-history article').should('have.length', 20);
    cy.get('[data-cip-source]')
      .contains('Read on GitHub')
      .should('have.attr', 'target', '_blank');
  });
});
