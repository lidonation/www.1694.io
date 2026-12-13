import { fixtureStake, setThemePreference } from '../support/accountFixtures';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const path = `/en/dreps/${id}`;

function owner(claimed = true) {
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/auth/session', {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', '**/dreps/*/profile-data', {
    isDrep: true,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: id,
    walletBalance: '1000000',
  });
  cy.intercept(
    'GET',
    '**/dreps/my-claimed-profiles',
    claimed ? [{ claimedDRepBech32: id }] : [],
  );
  cy.intercept('GET', '**/dreps/verify-ownership*', {
    result: true,
    signatures: [],
  });
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
}

function storeDraft(win: Cypress.AUTWindow) {
  return new Promise<void>((resolve, reject) => {
    const request = win.indexedDB.open('profile-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put(
        {
          values: { givenName: 'PRIVATE DRAFT' },
          baseHash: null,
          savedAt: Date.UTC(2026, 10, 14),
        },
        [1, 0, fixtureStake, id],
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

describe('Profile ownership (#307)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`keeps owner actions and confirmed local discard usable at ${width}px in ${theme}`, () => {
        owner();
        cy.viewport(width, 900);
        cy.visit(path, {
          onBeforeLoad(win) {
            setThemePreference(win, theme);
          },
        });
        cy.contains('a', 'Edit profile').should('be.visible');
        cy.window().then(storeDraft);
        cy.reload();
        cy.contains(
          'You have an unpublished draft, saved November 14, 2026',
        ).should('be.visible');
        cy.contains('a', 'Continue editing').should(
          'have.attr',
          'href',
          `/en/dreps/workflow/profile/update/step1?drep=${id}`,
        );
        cy.get('main')
          .should('contain', 'Published biography')
          .and('not.contain', 'PRIVATE DRAFT')
          .and('not.contain', 'Edit Metadata')
          .and('not.contain', 'Write a note');
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.contains('button', 'Discard draft').click();
        cy.get('[role="dialog"]').should(
          'contain',
          'does not change the published profile',
        );
        cy.contains('button', 'Keep draft').should('have.focus');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.contains('button', 'Discard draft').should('have.focus');
        cy.contains('button', 'Discard draft').click();
        cy.get('[role="dialog"]').within(() =>
          cy.contains('button', 'Keep draft').click(),
        );
        cy.contains('You have an unpublished draft').should('be.visible');
        cy.contains('button', 'Discard draft').click();
        cy.screenshot(`profile-owner-discard-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.get('[role="dialog"]').within(() =>
          cy.contains('button', 'Discard draft').click(),
        );
        cy.contains('You have an unpublished draft').should('not.exist');
        cy.contains('a', 'Edit profile').should('have.focus');
        cy.get('main').should('contain', 'Published biography');
        cy.reload();
        cy.contains('a', 'Edit profile').should('be.visible');
        cy.contains('You have an unpublished draft').should('not.exist');
      });

  it('an unclaimed owner opens sign-in without leaving the profile', () => {
    owner(false);
    cy.visit(path);
    cy.contains('a', 'Edit profile').should('not.exist');
    cy.contains('button', 'Claim profile').click();
    cy.get('[role="dialog"]').should('contain', 'Sign in to 1694.io');
    cy.location('pathname').should('eq', path);
  });
});
