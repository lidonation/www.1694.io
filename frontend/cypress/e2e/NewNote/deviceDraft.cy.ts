import { bech32 } from 'bech32';
import { blake2b } from 'blakejs';
import {
  fixtureDRep as drep,
  stubDRepSession,
} from '../../support/accountFixtures';
import type { CardanoBrowserWallet } from '@/models/wallet';

const api = () => Cypress.expose('backendUrl');
function reads() {
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
  cy.intercept('GET', '**/dreps/verify-ownership*', { result: true });
  cy.intercept('GET', '**/dreps/*/claimed-profiles', (req) => {
    const voter = decodeURIComponent(
      new URL(req.url).pathname.split('/').at(-2)!,
    );
    req.reply([{ claimedDRepBech32: voter }]);
  });
}
function browserWallet(win: Cypress.AUTWindow) {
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
}
function waitForSavedDraft() {
  cy.window().then(
    (win) =>
      new Cypress.Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 10000;
        const opening = win.indexedDB.open('profile-drafts', 1);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const db = opening.result;
          const read = () => {
            const transaction = db.transaction('drafts', 'readonly');
            const request = transaction.objectStore('drafts').getAll();
            let saved = false;
            request.onsuccess = () => {
              saved = request.result.some(
                ({ values }) =>
                  values.postTitle === 'An interrupted draft' &&
                  values.postText ===
                    'Keep this unpublished note through sign-in.' &&
                  values.postVisibility === 'delegators',
              );
            };
            transaction.oncomplete = () => {
              if (saved) {
                db.close();
                resolve();
              } else if (Date.now() >= deadline) {
                db.close();
                reject(
                  new Error(
                    'The complete note draft was not saved to IndexedDB',
                  ),
                );
              } else win.setTimeout(read, 25);
            };
            transaction.onerror = () => {
              db.close();
              reject(transaction.error);
            };
          };
          read();
        };
      }),
  );
}
function fill() {
  cy.get('#note-title')
    .should('be.enabled')
    .clear()
    .type('An interrupted draft');
  cy.get('#note-text')
    .clear()
    .type('Keep this unpublished note through sign-in.');
  cy.contains('label', 'Delegators only').click();
  waitForSavedDraft();
}
for (const width of [375, 1280]) {
  it(`restores after reload and discards only this browser draft at ${width}px`, () => {
    cy.viewport(width, 900);
    stubDRepSession();
    reads();
    cy.visit(`/en/dreps/workflow/notes/new?drep=${drep}`);
    fill();
    cy.get('header a[href="/en"]').first().click();
    cy.get('[role=alertdialog]').should(
      'contain.text',
      'so you can carry on later',
    );
    cy.contains('button', 'Keep writing').click();
    cy.reload();
    cy.contains('[role=status]', 'Draft restored.').should('be.visible');
    cy.get('#note-title').should('have.value', 'An interrupted draft');
    cy.contains("They are lost if this browser's site data is cleared.").should(
      'be.visible',
    );
    cy.contains('button', 'Discard this draft').click();
    cy.get('#note-title').should('have.value', '');
    cy.reload();
    cy.get('#note-title').should('be.enabled').and('have.value', '');
    cy.contains('Draft restored.').should('not.exist');
  });
  it(`401, same-wallet sign-in and sharing recovery at ${width}px`, () => {
    cy.viewport(width, 900);
    reads();
    // Session-scoped claims, not the legacy voter-scoped endpoint, grant access.
    const walletDRep = bech32.encode(
      'drep',
      bech32.toWords(blake2b(new Uint8Array(32).fill(0x11), undefined, 28)),
    );
    cy.intercept('GET', '**/dreps/my-claimed-profiles', [
      { claimedDRepBech32: walletDRep },
    ]);
    cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/dreps/*/profile-data', { isDrep: true });
    cy.intercept('GET', '**/dreps/*/is-registered', { registered: true });
    cy.intercept('POST', '**/auth/logout', { success: true });
    cy.intercept('POST', '**/auth/login', (req) =>
      req.reply({
        session: {
          stakeKey: req.body.stakeKey ?? 'fixture-stake',
          loginMethod: 'hot_wallet',
          expiresAt: '2099-01-01',
        },
      }),
    ).as('login');
    cy.intercept('POST', `${api()}/notes/new`, {
      statusCode: 401,
      body: {},
    }).as('expired');
    cy.visit('/en/dreps/workflow/notes/new', { onBeforeLoad: browserWallet });
    cy.contains('button', 'Sign in', { timeout: 60000 }).click();
    cy.contains('button', 'Eternl').click();
    cy.wait('@login', { requestTimeout: 15000 });
    fill();
    // Assert the leave dialog only after the complete draft is persisted.
    cy.get('header a[href="/en"]').first().click();
    cy.get('[role=alertdialog]').should(
      'contain.text',
      'so you can carry on later',
    );
    cy.contains('button', 'Keep writing').click();
    cy.contains('button', 'Publish note').click();
    cy.wait('@expired');
    cy.contains('h2', 'Your session has ended').should('be.visible');
    cy.get('[role=dialog]')
      .should('contain.text', 'with its sharing choice')
      .and('contain.text', 'need to be added again');
    cy.contains('button', 'Sign in again').click();
    cy.contains('button', 'Eternl').click();
    cy.wait('@login', { requestTimeout: 15000 });
    cy.get('#note-title')
      .should('be.enabled')
      .and('have.value', 'An interrupted draft');
    cy.get('#note-text').should(
      'have.value',
      'Keep this unpublished note through sign-in.',
    );
    cy.contains('label', 'Delegators only')
      .find('[role=radio]')
      .should('have.attr', 'aria-checked', 'true');
    cy.contains('[role=status]', 'Draft restored.').should('be.visible');
  });
}
