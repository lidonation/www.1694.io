import 'cypress-axe';
import rows from '../fixtures/entity-wallet-links.json';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import ja from '../../messages/ja.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import zh from '../../messages/zh.json';
const catalogs = { en, de, ja, sw, vi, zh };
const options = ['key', 'native_script', 'plutus_script'].map((kind, i) => ({
  action: {
    ...rows[0].action,
    ref: `${'a'.repeat(64)}#${i}`,
    title: `Governance action ${i}`,
  },
  stakeAddress: rows[0].stakeAddress,
  kind,
  route: i === 0 ? 'signed_message' : i === 1 ? 'transaction' : 'person',
  rewardAccount: null,
  sharedWithActions: 0,
}));
function noOverflow(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
  cy.get('[data-managed-wallet] button, [role=dialog] button').each(
    (button) => {
      const rect = button[0].getBoundingClientRect();
      expect(rect.left).to.be.at.least(0);
      expect(rect.right).to.be.at.most(width);
      expect(rect.height).to.be.at.least(44);
    },
  );
}
describe('Linked wallets (#517)', () => {
  for (const [locale, catalog] of Object.entries(catalogs)) {
    it(`${locale} 375px: seven states and accessible dialogs remain within the viewport`, () => {
      const t = catalog.entityWallets;
      cy.viewport(375, 900);
      cy.intercept('GET', '**/entities/kijani-labs/wallet-links', {
        body: rows,
      });
      cy.intercept('GET', '**/entities/kijani-labs/wallet-links/actions', {
        body: options,
      });
      cy.visit(`/${locale}/dev/entity-wallets`);
      cy.get('[data-managed-wallet]').should('have.length', 7);
      noOverflow(375);
      cy.contains('button', t.link).click();
      cy.get('[role=dialog]:visible').within(() => {
        cy.get('h2').should('be.focused');
        cy.contains('Governance action 0').should('be.visible');
        cy.contains(t.methods.key).should('be.visible');
        cy.contains('button', t.cancel).click();
      });
      cy.contains('button', t.link).should('be.focused');
      cy.get('[data-managed-wallet=last_confirmed]')
        .contains('button', t.withdraw)
        .click();
      cy.get('[role=dialog]:visible').within(() => {
        cy.get('h2').should('be.focused');
        cy.contains('button', t.confirm).should('be.disabled');
        cy.get('textarea').type('A public reason kept as written');
        cy.contains('button', t.confirm).should('not.be.disabled');
      });
      noOverflow(375);
      cy.screenshot(`wallets-${locale}-375-withdraw`, { capture: 'viewport' });
      cy.get('[role=dialog]:visible').contains('button', t.cancel).click();
      cy.get('[data-managed-wallet=last_confirmed]')
        .contains('button', t.withdraw)
        .should('be.focused');
      cy.contains(t.unchanged).should('be.visible');
    });
  }
  it('1280px dark: real Tab containment, Escape and focus return; no serious axe findings', () => {
    cy.viewport(1280, 1000);
    cy.intercept('GET', '**/entities/kijani-labs/wallet-links', { body: rows });
    cy.intercept('GET', '**/entities/kijani-labs/wallet-links/actions', {
      body: options,
    });
    cy.visit('/en/dev/entity-wallets', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
      },
    });
    cy.get('[data-managed-wallet]').should('have.length', 7);
    cy.contains('button', 'Link a wallet').click();
    cy.get('[role=dialog]:visible h2').should('be.focused');
    cy.get('[role=dialog]:visible').contains('Governance action 0');
    for (let i = 0; i < 8; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().closest('[role=dialog]').should('exist');
    }
    cy.injectAxe();
    cy.checkA11y('[role=dialog]:not([hidden])', {
      includedImpacts: ['critical', 'serious'],
    });
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.contains('button', 'Link a wallet').should('be.focused');
    cy.get('[data-managed-wallet=linked]')
      .contains('button', 'Withdraw link')
      .click();
    for (let i = 0; i < 8; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().closest('[role=dialog]').should('exist');
    }
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[data-managed-wallet=linked]')
      .contains('button', 'Withdraw link')
      .should('be.focused');
    noOverflow(1280);
    cy.screenshot('wallets-en-1280-dark', { capture: 'fullPage' });
  });
});
