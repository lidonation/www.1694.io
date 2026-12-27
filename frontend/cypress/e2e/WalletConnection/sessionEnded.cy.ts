import 'cypress-axe';
import { blake2b } from 'blakejs';
import { bech32 } from 'bech32';
import type { CardanoBrowserWallet } from '@/models/wallet';
import { markdownView } from '../../support/markdownEditor';

const walletDRep = bech32.encode(
  'drep',
  bech32.toWords(blake2b(new Uint8Array(32).fill(0x11), undefined, 28)),
);

for (const width of [375, 1280]) {
  it(`restores a note after API session rejection at ${width}px without leaving the editor`, () => {
    cy.viewport(width, 900);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
    cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/auth/oauth/providers*', []);
    cy.intercept('GET', '**/voters/*/delegation', {});
    cy.intercept('GET', '**/dreps/my-claimed-profiles', [
      { claimedDRepBech32: walletDRep },
    ]);
    cy.intercept('GET', '**/dreps/*/is-registered', { registered: true });
    cy.intercept('GET', '**/dreps/*/profile-data', {});
    cy.intercept('GET', '**/dreps/verify-ownership*', { result: true });
    cy.intercept('POST', '**/auth/logout', { success: true });
    cy.intercept('POST', '**/auth/login', {
      session: {
        stakeKey: 'fixture-stake',
        loginMethod: 'hot_wallet',
        expiresAt: '2099-01-01',
      },
    }).as('login');
    cy.intercept('POST', '**/notes/new', { statusCode: 401, body: {} }).as(
      'expired',
    );
    cy.visit('/en/dreps/workflow/notes/new', {
      onBeforeLoad(win) {
        // Key presses let the unsaved-note prompt open, and nothing answers it
        // when a failed test leaves the page, so the run would hang.
        win.addEventListener('beforeunload', (event) =>
          event.stopImmediatePropagation(),
        );
        win.cardano = {
          eternl: {
            name: 'Eternl',
            apiVersion: '1.0.0',
            supportedExtensions: [{ cip: 95 }],
            icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
            isEnabled: async () => false,
            enable: async () => ({
              getNetworkId: async () => 0,
              getBalance: async () => '1a000f4240',
              getChangeAddress: async () => `60${'00'.repeat(28)}`,
              getRewardAddresses: async () => [`e0${'11'.repeat(28)}`],
              signData: async () => ({
                signature: 'fixture-signature',
                key: 'fixture-key',
              }),
              cip95: {
                getPubDRepKey: async () => '11'.repeat(32),
                getRegisteredPubStakeKeys: async () => [],
                getUnregisteredPubStakeKeys: async () => [],
              },
            }),
          } as unknown as CardanoBrowserWallet,
        };
      },
    });
    cy.wait('@firstEpoch', { timeout: 60000 });
    cy.get('[data-note-composer-page]')
      .contains('button', /^Sign in$/, { timeout: 60000 })
      .click();
    cy.get('[role=dialog]').should('be.visible');
    cy.contains('button', 'Eternl').click();
    cy.wait('@login', { requestTimeout: 30000 });
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('[data-testid="post-title-input"]').type('An interrupted draft');
    markdownView('[data-note-composer-page]').type(
      'Keep this unpublished note through sign-in.',
    );
    cy.contains('label', 'Delegators only').find('[role=radio]').click();
    cy.contains('button', 'Publish note').click();
    cy.wait('@expired');
    cy.contains('h2', 'Your session has ended').should('be.visible');
    cy.get('[role=dialog]').should(($dialog) => {
      expect($dialog[0].getBoundingClientRect().width).to.be.at.most(
        width === 375 ? 343 : 480,
      );
    });
    cy.injectAxe();
    cy.checkA11y('[role=dialog]');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.contains('h2', 'Your session has ended').should('be.visible');
    cy.get('[data-slot="dialog-backdrop"]').click({ force: true });
    cy.contains('h2', 'Your session has ended').should('be.visible');
    for (let i = 0; i < 4; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().closest('[role="dialog"]').should('exist');
    }
    cy.screenshot(`session-ended-${width}`, { capture: 'viewport' });
    cy.contains('button', 'Sign in again').click();
    cy.contains('button', 'Eternl').click();
    cy.wait('@login', { requestTimeout: 30000 });
    cy.get('[role="dialog"]').should('not.exist');
    cy.location('pathname').should('eq', '/en/dreps/workflow/notes/new');
    cy.get('[data-testid="post-title-input"]').should(
      'have.value',
      'An interrupted draft',
    );
    cy.get('[data-note-composer-page] textarea[data-editor-text]').should(
      'have.value',
      'Keep this unpublished note through sign-in.',
    );
    cy.contains('label', 'Delegators only')
      .find('[role=radio]')
      .should('have.attr', 'aria-checked', 'true');
    cy.get('@expired.all').should('have.length', 1);
    cy.contains('button', 'Discard this draft').click();
    cy.get('[data-testid="post-title-input"]').should('have.value', '');
  });
}
