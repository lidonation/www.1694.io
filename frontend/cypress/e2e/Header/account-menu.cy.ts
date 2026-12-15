import { openWalletLogin } from '../../support/walletMenu';
import { bech32 } from 'bech32';
import { blake2b } from 'blakejs';
import { PROFILE_LIMITS } from '../../../src/tests/fixtures/profileLimits';
import type { CardanoBrowserWallet } from '@/models/wallet';

// Match the wallet's CIP-95 DRep key so login does not launch a new claim.
const first = bech32.encode(
  'drep',
  bech32.toWords(blake2b(new Uint8Array(32).fill(0x22), undefined, 28)),
);
const second = bech32.encode(
  'drep',
  bech32.toWords(new Uint8Array(28).fill(2)),
);
const longName =
  'A profile name long enough to truncate on a phone without losing its accessible name';

function signIn(theme = 'light', owner = true) {
  const api = {
    getNetworkId: async () => 0,
    getBalance: async () => '1a000f4240',
    getChangeAddress: async () => `60${'00'.repeat(28)}`,
    getRewardAddresses: async () => [`e0${'11'.repeat(28)}`],
    signData: async () => ({
      signature: 'fixture-signature',
      key: 'fixture-key',
    }),
    cip95: {
      getPubDRepKey: async () => (owner ? '22'.repeat(32) : ''),
      getRegisteredPubStakeKeys: async () => [],
      getUnregisteredPubStakeKeys: async () => [],
    },
  };
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/dreps/metadata/limits', PROFILE_LIMITS);
  cy.intercept('POST', '**/auth/login', {
    session: {
      stakeKey: bech32.encode(
        'stake_test',
        bech32.toWords([0xe0, ...new Uint8Array(28).fill(0x11)]),
      ),
      loginMethod: 'hot_wallet',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
    user: {},
  }).as('login');
  cy.intercept('GET', '**/dreps/*/is-registered', { registered: owner });
  const claimed = owner
    ? [{ claimedDRepBech32: first }, { claimedDRepBech32: second }]
    : [];
  cy.intercept('GET', '**/dreps/*/claimed-profiles', claimed);
  cy.intercept('GET', '**/dreps/my-claimed-profiles', claimed);
  cy.intercept('GET', '**/dreps/verify-ownership*', { result: owner });
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/dreps/*/voter', {});
  cy.intercept('GET', '**/dreps/*/metadata', (req) =>
    req.reply(200, {
      body: {
        givenName: req.url.includes(second) ? longName : 'Ada Lovelace',
      },
    }),
  );
  cy.visit('/en', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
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
  cy.get('[data-wallet-trigger]').click();
  openWalletLogin();
  cy.contains('button', 'Eternl').click();
  cy.contains('button', 'Sign in to your account only').click();
  cy.wait('@login', { requestTimeout: 15000 });
  cy.get('[role=dialog]').should('not.exist');
  cy.get('[data-slot=dialog-backdrop][data-open]', { timeout: 10000 }).should(
    'not.exist',
  );
  cy.get('[data-wallet-trigger]').should(
    'have.attr',
    'aria-label',
    'Wallet, connected',
  );
}

afterEach(() => {
  cy.location('pathname').then((path) => {
    if (path.includes('/dreps/workflow/profile/update')) {
      cy.get('input[name=profileName]', { timeout: 10000 }).type(' cleanup');
      cy.get('header a[href="/en"]').first().click();
      cy.get('[role="alertdialog"]').should(
        'contain.text',
        'Your changes to this profile have not been submitted.',
      );
      cy.contains('button', 'Leave without saving').click();
      cy.location('pathname').should('equal', '/en');
    }
  });
});

for (const theme of ['light', 'dark']) {
  for (const width of [375, 1280]) {
    it(`switches profiles without ending the session at ${width}px in ${theme}`, () => {
      cy.viewport(width, 900);
      signIn(theme);
      cy.get('[data-wallet-trigger]').click();
      cy.contains('[role=menuitemradio]', 'Ada Lovelace').should('be.visible');
      cy.contains('[role=menuitem]', 'Edit profile').should('be.visible');
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[data-wallet-trigger]').focus();
      cy.press(Cypress.Keyboard.Keys.DOWN);
      cy.contains('[role=menu]', 'Connected with Eternl').should('be.visible');
      cy.contains('[role=menu]', 'Preview').should('be.visible');
      cy.contains('[role=menuitemradio]', 'Ada Lovelace')
        .should('be.focused')
        .and('have.attr', 'aria-checked', 'true');
      cy.press(Cypress.Keyboard.Keys.DOWN);
      cy.contains('[role=menuitemradio]', longName)
        .should('be.focused')
        .click()
        .should('have.attr', 'aria-checked', 'true');
      cy.contains('[role=menuitemradio]', longName)
        .find('span[title]')
        .should(($name) => {
          expect($name[0].scrollWidth).to.be.greaterThan($name[0].clientWidth);
          expect($name[0].getAttribute('title')).to.equal(longName);
        });
      cy.contains('[role=menuitem]', 'My DRep profile').should(
        'have.attr',
        'href',
        `/en/dreps/${second}`,
      );
      cy.contains('[role=menuitem]', 'Write a note').should(
        'have.attr',
        'href',
        `/en/dreps/workflow/notes/new?drep=${second}`,
      );
      cy.get('[role=menu]').should(($menu) => {
        const box = $menu[0].getBoundingClientRect();
        expect(box.left).to.be.at.least(15);
        expect(box.right).to.be.at.most(width - 15);
        expect($menu[0].scrollWidth).to.be.at.most($menu[0].clientWidth);
      });
      cy.screenshot(`account-menu-${width}-${theme}`, { capture: 'viewport' });
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[data-wallet-trigger]').should('be.focused');
      if (width === 375) {
        cy.get('.header-mobile-trigger button[aria-haspopup="dialog"]').click();
        cy.get('[role=radiogroup]')
          .contains('[role=radio]', longName)
          .should('have.attr', 'aria-checked', 'true');
        cy.get('[role=dialog]')
          .contains('a', 'Write a note')
          .should(
            'have.attr',
            'href',
            `/en/dreps/workflow/notes/new?drep=${second}`,
          );
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[data-slot=dialog-backdrop][data-open]', {
          timeout: 10000,
        }).should('not.exist');
      }
      cy.get('[data-wallet-trigger]').click();
      cy.contains('[role=menuitem]', 'Sign out / switch wallet').click();
      cy.get('[data-wallet-trigger]').should(
        'have.attr',
        'aria-label',
        'Wallet',
      );
      // Session state clears before the asynchronous sign-out menu closes.
      cy.get('[role=menu]').should('not.exist');
      cy.get('[data-wallet-trigger]').click();
      cy.contains('[role=menuitem]', 'Voting and survey roles', {
        timeout: 10000,
      }).should('be.visible');
      cy.contains('[role=menu]', 'Your profiles').should('not.exist');
    });
  }
}

it('a signed-in person without a DRep can claim and visit their voter page', () => {
  cy.viewport(1280, 900);
  signIn('light', false);
  cy.get('[data-wallet-trigger]').click();
  cy.contains('[role=menuitem]', 'Claim a DRep profile').should('be.visible');
  cy.contains('[role=menuitem]', 'My voter page').should('be.visible');
  cy.contains('[role=menuitem]', 'Edit profile').should('not.exist');
  cy.contains('[role=menuitem]', 'Sign out / switch wallet').should(
    'be.visible',
  );
});

it("editing A then B loads B in the real editor and restores only A's own saved draft", () => {
  cy.viewport(1280, 900);
  signIn();
  cy.intercept('GET', '**/dreps/*/voter', (req) =>
    req.reply({
      metadata: {
        hash: 'fixture-hash',
        json_metadata: {
          body: {
            givenName: req.url.includes(second)
              ? 'Bob profile'
              : 'Alice profile',
            ...(req.url.includes(second)
              ? {}
              : { objectives: 'Only Alice objectives' }),
          },
        },
      },
    }),
  );
  cy.get('[data-wallet-trigger]').click();
  cy.contains('[role=menuitem]', 'Edit profile').click();
  cy.location('pathname', { timeout: 10000 }).should(
    'equal',
    '/en/dreps/workflow/profile/update/step1',
  );
  cy.get('input[name=profileName]')
    .should('have.value', 'Alice profile')
    .clear()
    .type('Unpublished Alice');
  cy.contains('button', 'Save draft').click();
  cy.get('[aria-label="Draft status"]').should('contain.text', 'Saved at');
  // Preserve the saved draft, but exercise discarding a later unsaved edit.
  cy.get('input[name=profileName]').type(' transient');
  cy.get('[data-wallet-trigger]').click();
  cy.contains('[role=menuitemradio]', longName).click();
  cy.contains('[role=menuitem]', 'Edit profile').click();
  cy.get('[role="alertdialog"]').should(
    'contain.text',
    'Leave without saving?',
  );
  cy.get('input[name=profileName]').should(
    'have.value',
    'Unpublished Alice transient',
  );
  cy.contains('button', 'Keep editing').click();
  cy.get('input[name=profileName]').should(
    'have.value',
    'Unpublished Alice transient',
  );
  cy.get('[data-wallet-trigger]').click();
  cy.contains('[role=menuitem]', 'Edit profile').click();
  cy.contains('button', 'Leave without saving').click();
  cy.get('[role="alertdialog"]').should('not.exist');
  cy.get('input[name=profileName]').should('have.value', 'Bob profile');
  cy.get('textarea[name=objectives]').should('have.value', '');
  // Make B dirty too: switching away must protect B, not only A.
  cy.get('input[name=profileName]').clear().type('Unpublished Bob');
  cy.get('[data-wallet-trigger]').click();
  cy.contains('[role=menuitemradio]', 'Ada Lovelace').click();
  cy.contains('[role=menuitem]', 'Edit profile').click();
  cy.get('[role="alertdialog"]').should(
    'contain.text',
    'Leave without saving?',
  );
  cy.contains('button', 'Leave without saving').click();
  cy.get('input[name=profileName]').should('have.value', 'Unpublished Alice');
  cy.get('textarea[name=objectives]').should(
    'have.value',
    'Only Alice objectives',
  );
});
