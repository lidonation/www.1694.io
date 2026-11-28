import type { CardanoBrowserWallet } from '@/models/wallet';

function setup(events = true) {
  const state = { reward: `e0${'11'.repeat(28)}`, network: 0 };
  const listeners = new Map<string, () => void>();
  const api = {
    getNetworkId: async () => state.network,
    getBalance: async () => '1a000f4240',
    getChangeAddress: async () => `60${'00'.repeat(28)}`,
    getRewardAddresses: async () => [state.reward],
    signData: async () => ({
      signature: 'fixture-signature',
      key: 'fixture-key',
    }),
    experimental: events
      ? {
          on: (name: string, callback: () => void) => {
            listeners.set(name, callback);
          },
          off: (name: string) => {
            listeners.delete(name);
          },
        }
      : {},
    cip95: {
      getPubDRepKey: async () => '',
      getRegisteredPubStakeKeys: async () => [],
      getUnregisteredPubStakeKeys: async () => [],
    },
  };
  cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/dreps/*/claimed-profiles', []);
  cy.intercept('GET', '**/dreps/*/profile-data', { isDrep: false });
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
  cy.intercept('POST', '**/auth/login', {
    session: {
      stakeKey: 'fixture-stake',
      loginMethod: 'hot_wallet',
      expiresAt: '2099-01-01',
    },
  }).as('verify');
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.cardano = {
        eternl: {
          name: 'Eternl',
          apiVersion: '1.0.0',
          supportedExtensions: [{ cip: 95 }],
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
          isEnabled: async () => false,
          enable: async () => api,
        } as unknown as CardanoBrowserWallet,
      };
    },
  });
  cy.wait('@firstEpoch', { timeout: 60000 });
  cy.get('[data-wallet-trigger]').filter(':visible').click();
  cy.contains('[role="menuitem"]', 'Connect wallet').click();
  cy.contains('button', 'Eternl').click();
  cy.wait('@verify', { timeout: 30000 });
  cy.get('[role="dialog"]').should('not.exist');
  cy.contains('You are signed in').should('be.visible');
  return { state, listeners };
}

for (const width of [375, 1280]) {
  describe(`Account-change recovery at ${width}px`, () => {
    beforeEach(() => cy.viewport(width, 900));
    it('signs out on an event, traps focus, and Not now returns to the wallet control', () => {
      const { state, listeners } = setup();
      cy.then(() => {
        state.reward = `e0${'22'.repeat(28)}`;
        listeners.get('accountChange')!();
      });
      cy.contains('h2', 'You have been signed out').should('be.visible');
      cy.contains('You were signed in as stake_test1').should('be.visible');
      cy.get('[role="dialog"]').should('have.length', 1);
      cy.get('[role="dialog"] button[aria-label="Close"]').should('not.exist');
      cy.focused().should('have.prop', 'tagName', 'H2');
      for (let index = 0; index < 5; index++) {
        cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().closest('[role="dialog"]').should('exist');
      }
      cy.contains('button', 'Not now').click();
      cy.get('[role="dialog"]').should('not.exist');
      cy.focused().should('have.attr', 'data-wallet-trigger');
      cy.window().then(
        (win) => expect(win.localStorage.getItem('loginToken1694')).to.be.null,
      );
      cy.then(() => expect(listeners.size).to.equal(0));
    });
    it('detects a wallet without events on focus and Sign in opens recovery on the same page', () => {
      const { state } = setup(false);
      cy.location('pathname').then((path) => {
        cy.window().then((win) => {
          state.reward = `e0${'22'.repeat(28)}`;
          win.dispatchEvent(new Event('focus'));
        });
        cy.contains('h2', 'You have been signed out').should('be.visible');
        cy.contains('button', 'Sign in').click();
        cy.contains('h2', 'Sign in to 1694.io').should('be.visible');
        cy.location('pathname').should('equal', path);
      });
    });
    it('uses the existing wrong-network state after a network-change event', () => {
      const { state, listeners } = setup();
      cy.then(() => {
        state.network = 1;
        listeners.get('networkChange')!();
      });
      cy.contains('h2', 'Your wallet is on a different network').should(
        'be.visible',
      );
      cy.contains('Eternl is set to Mainnet').should('be.visible');
      cy.contains('button', 'Cancel').click();
      cy.get('[role="dialog"]').should('not.exist');
    });
  });
}
