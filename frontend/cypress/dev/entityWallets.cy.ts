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
  stakeAddress:
    'stake_test1uz368gar5w368gar5w368gar5w368gar5w368gar5w368gc2a5g6e',
  kind,
  route: ['signed_message', 'transaction', 'person', 'person'][i],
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

describe('Key-address signing (#518)', () => {
  it('375px: key chooser opens the exact message and offers offline signing without a transaction', () => {
    cy.viewport(375, 900);
    const message = `1694.io: control of a stake address\nStake address: ${options[0].stakeAddress}\nSign this only on 1694.io.`;
    const dataHex = Array.from(new TextEncoder().encode(message), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const issued = Date.now();
    cy.intercept('GET', '**/entities/kijani-labs/wallet-links', { body: rows });
    cy.intercept('GET', '**/entities/kijani-labs/wallet-links/actions', {
      body: options,
    });
    cy.intercept('POST', '**/entities/kijani-labs/wallet-links/challenge', {
      body: {
        challengeId: '00000000-0000-4000-8000-000000000008',
        stakeAddress: options[0].stakeAddress,
        networkId: 0,
        message,
        dataHex,
        issuedAt: new Date(issued).toISOString(),
        expiresAt: new Date(issued + 600_000).toISOString(),
      },
    }).as('issue');
    cy.visit('/en/dev/entity-wallets');
    cy.contains('button', 'Link a wallet').click();
    cy.get('[role=dialog]:visible').contains('button', 'Continue').click();
    cy.wait('@issue')
      .its('request.body')
      .should('deep.equal', { action: options[0].action.ref });
    cy.get('[data-signing-state=review]').within(() => {
      cy.get('pre')
        .should('have.text', message)
        .and('have.attr', 'translate', 'no');
      cy.contains('What readers will see');
    });
    cy.get('[role=dialog]:visible h2').should('be.focused');
    noOverflow(375);
    cy.screenshot('wallet-signing-en-375', { capture: 'viewport' });
    cy.contains('button', 'My wallet cannot sign with the stake key').click();
    cy.get('[data-signing-state=offline]').within(() => {
      cy.contains('No transaction is needed');
      cy.get('input[type=file]').should('exist');
    });
    noOverflow(375);
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.contains('button', 'Link a wallet').should('be.focused');
    cy.contains('Nothing was linked.').should('be.visible');
  });
});
