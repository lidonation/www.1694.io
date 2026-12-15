const address =
  'addr_test1vqrswpc8qurswpc8qurswpc8qurswpc8qurswpc8qurswpcjw59ta';

const snapshot = {
  network: 'preview',
  address,
  balance: {
    state: 'available',
    value: '1000001',
    observedAt: '2026-12-15T10:00:00.000Z',
  },
  sponsorship: {
    state: 'available',
    value: { transactions: '2', feesLovelace: '1000' },
    observedAt: '2026-12-15T10:00:00.000Z',
  },
};

describe('Public footer wallet', () => {
  it('shows the balance on mobile and keeps the address selectable if copying fails', () => {
    cy.viewport(320, 740);
    cy.intercept('GET', '**/footer/platform-wallet/preview', snapshot);
    cy.visit('/en/dev/components', {
      onBeforeLoad(win) {
        Object.defineProperty(win.navigator, 'clipboard', {
          value: { writeText: cy.stub().rejects() },
          configurable: true,
        });
      },
    });
    cy.get('footer').contains('1.000001 ADA').should('be.visible');
    cy.get('footer').contains('button', 'Donate to 1694.io').focus().click();
    cy.get('[role="dialog"]').within(() => {
      cy.contains('Receiving network: Cardano Preview').should('be.visible');
      cy.contains('code', address).should('be.visible');
      cy.contains('button', 'Copy address').click();
      cy.get('[role="status"]').should('contain.text', 'Could not copy');
    });
    cy.get('[role="dialog"]').then(($dialog) => {
      expect($dialog[0].scrollWidth).to.be.at.most($dialog[0].clientWidth);
    });
    cy.get('[role="dialog"]').find('button').first().click();
    cy.focused().should('contain.text', 'Donate to 1694.io');
  });
});
