import 'cypress-axe';
import en from '../../../messages/en.json';
import type { CardanoBrowserWallet } from '@/models/wallet';
import {
  setThemePreference,
  stubAccountReads,
} from '../../support/accountFixtures';

function visitWithWallet(
  enable: CardanoBrowserWallet['enable'],
  theme = 'light',
) {
  cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  stubAccountReads();
  cy.visit('/en', {
    onBeforeLoad(win) {
      setThemePreference(win, theme);
      win.cardano = {
        eternl: {
          name: 'Eternl',
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
          apiVersion: '1.0.0',
          supportedExtensions: [{ cip: 95 }],
          isEnabled: async () => false,
          enable,
        },
      };
    },
  });
  cy.wait('@firstEpoch', { timeout: 30000 });
  cy.get('header button[aria-label="Wallet"]').filter(':visible').click();
  cy.contains('[role="menuitem"]', 'Connect wallet').click();
}

for (const width of [375, 767, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`Single-modal wallet sign-in at ${width}px ${theme}`, () => {
      beforeEach(() => cy.viewport(width, 900));
      it('focuses the title, uses tappable rows, announces connection decline and returns focus', () => {
        let reject!: (error: unknown) => void;
        const enable = Cypress.sinon.stub().callsFake(
          () =>
            new Promise((_resolve, no) => {
              reject = no;
            }),
        );
        visitWithWallet(enable, theme);
        cy.get('[role="dialog"]')
          .should('have.length', 1)
          .and(($dialog) => {
            expect($dialog[0].getBoundingClientRect().width).to.equal(
              width < 768
                ? $dialog[0].ownerDocument.body.getBoundingClientRect().width -
                    32
                : 480,
            );
          });
        cy.focused().should('have.prop', 'tagName', 'H2');
        // Audit only once the dialog has rendered and taken focus: checkA11y
        // does not retry, so an earlier call can race the opening modal.
        cy.injectAxe();
        cy.checkA11y('[role="dialog"]');
        for (let index = 0; index < 8; index++) {
          cy.press(Cypress.Keyboard.Keys.TAB);
          cy.focused().closest('[role="dialog"]').should('exist');
        }
        cy.contains('button', 'Eternl')
          .should(($row) => {
            expect($row[0].getBoundingClientRect().height).to.be.at.least(44);
          })
          .click();
        cy.contains('h2', 'Connect Eternl').should('be.visible');
        cy.contains('Connection').should('be.visible');
        cy.focused().closest('[role="dialog"]').should('exist');
        cy.wrap(null)
          .should(() => expect(reject).to.be.a('function'))
          .then(() => reject({ code: -3, info: 'User refused' }));
        cy.contains('You declined the connection').should('be.visible');
        cy.get('[role="status"][aria-live="polite"]').should(
          'have.text',
          'You are not signed in',
        );
        cy.then(() => expect(enable.callCount).to.equal(1));
        if (width < 768) {
          cy.contains('button', 'Try again').then(($retry) => {
            cy.contains('button', 'Choose another wallet').should(($other) => {
              expect($other[0].getBoundingClientRect().top).to.be.greaterThan(
                $retry[0].getBoundingClientRect().bottom,
              );
            });
          });
        }
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[role="dialog"]').should('not.exist');
        cy.focused().should('have.attr', 'aria-label', 'Wallet');
      });
    });
  }
}

describe('Browser wallet outcomes through the real Mesh adapter', () => {
  it('reports wrong network before asking for a signature', () => {
    visitWithWallet(
      Cypress.sinon.stub().resolves({ getNetworkId: async () => 1 }),
    );
    cy.contains('button', 'Eternl').click();
    cy.contains('h2', 'Your wallet is on a different network').should(
      'be.visible',
    );
    cy.contains('Eternl is set to Mainnet').should('be.visible');
    cy.contains('button', 'Try again').should('be.visible');
  });
  it('shows the free signature and stake address, then handles signature decline', () => {
    let reject!: (error: unknown) => void;
    const api = {
      getNetworkId: async () => 0,
      getBalance: async () => '1a000f4240',
      getChangeAddress: async () => `60${'00'.repeat(28)}`,
      getRewardAddresses: async () => [`e0${'00'.repeat(28)}`],
      signData: () =>
        new Promise((_resolve, no) => {
          reject = no;
        }),
      cip95: {
        getPubDRepKey: async () => undefined,
        getRegisteredPubStakeKeys: async () => [],
      },
    };
    visitWithWallet(Cypress.sinon.stub().resolves(api));
    cy.contains('button', 'Eternl').click();
    cy.contains('button', 'Sign in to your account only').click();
    cy.contains('h2', 'Sign a message to sign in').should('be.visible');
    cy.contains('Signature · no fee').should('be.visible');
    cy.contains('stake_test1').should('be.visible');
    cy.wrap(null)
      .should(() => expect(reject).to.be.a('function'))
      .then(() => reject({ code: 3, info: 'User declined' }));
    cy.contains('You declined the signature').should('be.visible');
    cy.contains('button', 'Choose another wallet').click();
    cy.contains('button', 'Eternl').should('be.visible');
    cy.get('[role="dialog"]').should('have.length', 1);
  });
});

describe('Signature verification and signed-in notice', () => {
  const api = {
    getNetworkId: async () => 0,
    getBalance: async () => '1a000f4240',
    getChangeAddress: async () => `60${'00'.repeat(28)}`,
    getRewardAddresses: async () => [`e0${'00'.repeat(28)}`],
    signData: async () => ({
      signature: 'fixture-signature',
      key: 'fixture-key',
    }),
    cip95: {
      getPubDRepKey: async () => undefined,
      getRegisteredPubStakeKeys: async () => [],
    },
  };
  it('shows verification failure without a successful sign-in', () => {
    cy.intercept('POST', '**/auth/login', {
      statusCode: 401,
      body: { message: 'Signature rejected' },
    }).as('verify');
    visitWithWallet(Cypress.sinon.stub().resolves(api));
    cy.contains('button', 'Eternl').click();
    cy.contains('button', 'Sign in to your account only').click();
    cy.wait('@verify');
    cy.contains('The signature could not be checked').should('be.visible');
    cy.contains('button', 'Try again').should('be.visible');
    cy.contains('You are signed in').should('not.exist');
  });
  it('closes on success, names the real account and stays on the same page', () => {
    cy.intercept('POST', '**/auth/login', {
      session: {
        stakeKey: 'fixture-stake',
        loginMethod: 'hot_wallet',
        expiresAt: '2099-01-01',
      },
    }).as('verify');
    visitWithWallet(Cypress.sinon.stub().resolves(api));
    cy.location('pathname').then((original) => {
      cy.contains('button', 'Eternl').click();
      cy.contains('button', 'Sign in to your account only').click();
      cy.wait('@verify');
      cy.get('[role="dialog"]').should('not.exist');
      cy.contains('You are signed in').should('be.visible');
      cy.contains('Signed in as stake_test1').should('be.visible');
      cy.location('pathname').should('equal', original);
      cy.focused().should('have.attr', 'aria-label', 'Wallet, connected');
      cy.get('header button[aria-label="Wallet, connected"]')
        .filter(':visible')
        .click();
      cy.contains('[role="menuitem"]', 'Sign out / switch wallet').click();
      cy.contains('You are signed in').should('not.exist');
    });
  });
});

describe('Cancelling a pending wallet prompt', () => {
  it('releases the page immediately, even when the extension does not answer', () => {
    const enable = Cypress.sinon.stub().callsFake(() => new Promise(() => {}));
    visitWithWallet(enable);
    cy.contains('button', 'Eternl').click();
    cy.contains('button', 'Cancel').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('header button[aria-label="Wallet"]').should(
      'not.have.attr',
      'aria-disabled',
    );
    cy.get('header button[aria-label="Wallet"]').filter(':visible').click();
    cy.contains('[role="menuitem"]', 'Connect wallet').click();
    cy.contains('button', 'Eternl').should('be.visible');
  });
});

describe('Role-first browser wallet connection', () => {
  it('probes on Preview without signing and offers only the registered DRep role', () => {
    const stakeSignature = Cypress.sinon.stub();
    const roleSignature = Cypress.sinon.stub();
    cy.intercept('POST', '**/auth/browser-wallet/challenge').as(
      'stakeChallenge',
    );
    cy.intercept('POST', '**/auth/governance/challenge').as('roleChallenge');
    cy.intercept('GET', '**/dreps/*/is-registered', { registered: true });
    visitWithWallet(
      Cypress.sinon.stub().resolves({
        getNetworkId: async () => 0,
        getRewardAddresses: async () => [`e0${'00'.repeat(28)}`],
        signData: stakeSignature,
        cip95: {
          getPubDRepKey: async () => '37'.repeat(32),
          signData: roleSignature,
        },
      }),
    );
    cy.contains('button', 'Eternl').click();
    cy.contains('h2', en.votingCenter.roleAccess.choose)
      .should('have.text', en.votingCenter.roleAccess.choose)
      .and('be.focused');
    cy.contains('button', 'Cardanizen').should('be.disabled');
    cy.contains('button', 'Stake pool operator').should('be.disabled');
    cy.contains('button', 'Committee member').should('be.disabled');
    cy.contains('button', /^DRep$/)
      .should('be.enabled')
      .click();
    cy.get('[data-testid="role-sign-in"]').should(
      'have.attr',
      'data-role',
      'drep',
    );
    cy.get('@stakeChallenge.all').should('have.length', 0);
    cy.get('@roleChallenge.all').should('have.length', 0);
    cy.then(() => {
      expect(stakeSignature).not.to.have.been.called;
      expect(roleSignature).not.to.have.been.called;
    });
  });
});
