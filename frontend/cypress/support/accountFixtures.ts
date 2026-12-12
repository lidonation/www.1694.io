import { bech32 } from 'bech32';

/** Deterministic Preview DRep and stake addresses shared by note fixtures. */
export const fixtureDRep = bech32.encode(
  'drep',
  bech32.toWords(new Uint8Array(28).fill(1)),
);
export const fixtureStake = bech32.encode(
  'stake_test',
  bech32.toWords(Uint8Array.from([0xe0, ...Array(28).fill(2)])),
);

/** Stores the site theme before the app reads its preferences. */
export function setThemePreference(win: Cypress.AUTWindow, theme: string) {
  win.localStorage.setItem('1694.preferences', JSON.stringify({ v: 1, theme }));
}

/** Account reads every header issues for a wallet session that owns no DRep. */
export function stubAccountReads(profile: object = { isDrep: false }) {
  cy.intercept('GET', '**/voters/*/delegation', {});
  cy.intercept('GET', '**/dreps/*/claimed-profiles', []);
  cy.intercept('GET', '**/dreps/*/profile-data', profile);
  cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
}

/** A restored login-file session for the fixture DRep, which owns its profile. */
export function stubDRepSession() {
  const api = Cypress.expose('backendUrl');
  cy.intercept('GET', `${api}/auth/session`, {
    stakeKey: fixtureStake,
    loginMethod: 'cardano_signer',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  cy.intercept('GET', `${api}/dreps/${fixtureStake}/profile-data`, {
    isDrep: true,
    selfDRepRaw: '01'.repeat(28),
    selfDRepView: fixtureDRep,
    walletBalance: '1000000',
  });
  cy.intercept('GET', `${api}/dreps/*/claimed-profiles`, [
    { claimedDRepBech32: fixtureDRep },
  ]);
  // Ownership is read from the session since add2fa45.
  cy.intercept('GET', `${api}/dreps/my-claimed-profiles`, [
    { claimedDRepBech32: fixtureDRep },
  ]);
  cy.intercept('GET', `${api}/dreps/verify-ownership*`, {
    result: true,
    signatures: [],
  });
}
