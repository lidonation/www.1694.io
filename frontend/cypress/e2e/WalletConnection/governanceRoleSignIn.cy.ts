import type { CardanoBrowserWallet } from '@/models/wallet';

const reward = `e0${'11'.repeat(28)}`;
const publicDrepKey = '37'.repeat(32);

function connect(cip95: boolean) {
  const signData = Cypress.sinon
    .stub()
    .resolves({ key: 'a4', signature: '84' });
  cy.intercept('GET', '**/auth/governance/session', { statusCode: 401 });
  cy.intercept('POST', '**/auth/governance/challenge', (request) => {
    request.reply({
      ...request.body,
      challengeId: 'fixture-challenge',
      networkId: 0,
      dataHex: 'aabb',
    });
  });
  cy.intercept('POST', '**/auth/governance/login', (request) => {
    expect(request.body).to.include({
      signature: '84',
      signatureKey: 'a4',
      challengeId: 'fixture-challenge',
    });
    request.reply({
      role: request.body.role,
      credential: request.body.credential,
      expiresAt: '2099-01-01',
    });
  }).as('verifyRole');
  cy.visit('/en/voting-center', {
    onBeforeLoad(win) {
      win.cardano = {
        fixture: {
          name: 'Fixture wallet',
          supportedExtensions: cip95 ? [{ cip: 95 }] : [],
          enable: async () => ({
            getNetworkId: async () => 0,
            getRewardAddresses: async () => [reward],
            ...(cip95
              ? {
                  cip95: { getPubDRepKey: async () => publicDrepKey, signData },
                }
              : {}),
          }),
        } as unknown as CardanoBrowserWallet,
      };
    },
  });
  cy.get('#governance-wallet').select('Fixture wallet');
  cy.contains('button', /^Connect wallet$/).click();
  return signData;
}

it('signs separately as delegator and DRep in the same wallet', () => {
  const sign = connect(true);
  cy.intercept('GET', '**/voting-center/queue', {
    fixture: 'voting-center-queue.json',
  }).as('queue');
  cy.contains('button', 'Sign in as a delegator').click();
  cy.wait('@verifyRole').its('request.body.role').should('equal', 'delegator');
  cy.contains('[role="status"]', 'Signed in as a delegator');
  cy.contains('button', 'Sign in as a DRep').click();
  cy.wait('@verifyRole').its('request.body.role').should('equal', 'drep');
  cy.wait('@queue');
  cy.contains('h1', 'Voting Center');
  cy.contains('table', 'Move to protocol version 11');
  cy.then(() => {
    expect(sign.firstCall.args).to.deep.equal([reward, 'aabb']);
    expect(sign.secondCall.args[0]).to.match(/^[0-9a-f]{56}$/);
    expect(sign.callCount).to.equal(2);
  });
});

it('shows no role sign-in button for a wallet without CIP-95', () => {
  const sign = connect(false);
  cy.contains(
    '[role="alert"]',
    'This wallet does not support governance message signing',
  );
  cy.contains('button', 'Sign in as a DRep').should('not.exist');
  cy.contains('button', 'Sign in as a delegator').should('not.exist');
  cy.then(() => expect(sign).not.to.have.been.called);
});
