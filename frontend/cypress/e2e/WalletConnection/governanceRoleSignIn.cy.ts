import { openWalletLogin } from '../../support/walletMenu';
import type { CardanoBrowserWallet } from '@/models/wallet';
import {
  fixtureDRep,
  fixtureStake,
  stubAccountReads,
} from '../../support/accountFixtures';

const reward = `e0${'02'.repeat(28)}`;
const publicDrepKey = '37'.repeat(32);

function connect(cip95: boolean) {
  const signData = Cypress.sinon
    .stub()
    .resolves({ key: 'a4', signature: '84' });
  stubAccountReads();
  cy.intercept('GET', '**/voters/*/delegation', { drep_raw: fixtureDRep });
  cy.intercept('GET', '**/auth/oauth/providers*', []);
  cy.intercept('GET', '**/dreps/*/is-registered', { registered: true });
  cy.intercept('GET', '**/dreps/verify-ownership*', { result: false });
  cy.intercept('GET', '**/entity-review/queues', { statusCode: 404, body: {} });
  cy.intercept('GET', '**/donor-names/mine', []);
  cy.intercept('GET', '**/notifications/*/all', []);
  cy.intercept('GET', '**/voting-center/notifications', { statusCode: 401 });
  cy.intercept('POST', '**/auth/login', {
    session: {
      stakeKey: fixtureStake,
      loginMethod: 'hot_wallet',
      expiresAt: '2099-01-01',
    },
  }).as('login');
  cy.intercept('GET', '**/governance-actions?*', {
    data: [],
    totalItems: 0,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: 0,
    updatedAt: null,
    epoch: null,
    chainEpoch: null,
    stale: false,
  });
  cy.intercept('GET', '**/voting-center/ballot?*', { entries: [] });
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
        eternl: {
          name: 'Eternl',
          apiVersion: '1.0.0',
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
          supportedExtensions: [{ cip: 95 }],
          isEnabled: async () => false,
          enable: async (options?: { extensions: { cip: number }[] }) => ({
            getNetworkId: async () => 0,
            getBalance: async () => '1a000f4240',
            getChangeAddress: async () => `60${'00'.repeat(28)}`,
            getRewardAddresses: async () => [reward],
            signData: async () => ({ key: 'a4', signature: '84' }),
            ...(cip95 && options?.extensions.some(({ cip }) => cip === 95)
              ? {
                  cip95: {
                    getPubDRepKey: async () => publicDrepKey,
                    getRegisteredPubStakeKeys: async () => [],
                    signData,
                  },
                }
              : {}),
          }),
        } as unknown as CardanoBrowserWallet,
      };
    },
  });
  cy.get('[data-wallet-trigger]').click();
  openWalletLogin();
  cy.contains('[role="tab"]', 'CardanoSigner').should('be.visible');
  cy.contains('button', 'Eternl').click();
  cy.contains('button', 'Sign in to your account only').should('be.visible');
  cy.get('@login.all').should('have.length', 0);
  cy.then(() => expect(signData).not.to.have.been.called);
  return signData;
}

it('signs separately as delegator and DRep in the same wallet', () => {
  const sign = connect(true);
  cy.intercept('GET', '**/voting-center/queue', {
    fixture: 'voting-center-queue.json',
  }).as('queue');
  cy.get('[role=dialog]')
    .contains('button', /^Cardanizen$/)
    .click();
  cy.contains('button', 'Sign with your wallet').click();
  cy.wait('@verifyRole').its('request.body.role').should('equal', 'delegator');
  cy.get('[role=dialog]').should('not.exist');
  cy.get('[data-wallet-trigger]').click();
  cy.get('[data-testid=wallet-menu-roles]').click();
  cy.get('[role=menuitem][data-role=drep]').click();
  cy.contains('button', 'Eternl').click();
  cy.get('[role=dialog]')
    .contains('button', /^DRep$/)
    .click();
  cy.contains('button', 'Sign with your wallet').click();
  cy.wait('@verifyRole').its('request.body.role').should('equal', 'drep');
  cy.wait('@queue');
  cy.contains('h1', 'Voting Center');
  cy.contains('table', 'Move to protocol version 11');
  cy.then(() => {
    expect(sign.firstCall.args).to.deep.equal([reward, 'aabb']);
    expect(sign.secondCall.args[0]).to.match(/^[0-9a-f]{56}$/);
    expect(sign.callCount).to.equal(2);
  });
  cy.get('@login.all').should('have.length', 0);
});

it('shows no role sign-in button for a wallet without CIP-95', () => {
  const sign = connect(false);
  cy.get('[role=dialog]')
    .contains('button', /^DRep$/)
    .should('be.disabled');
  cy.get('[role=dialog]')
    .contains('button', /^Cardanizen$/)
    .should('be.disabled');
  cy.contains('button', 'Sign with your wallet').should('not.exist');
  cy.get('@verifyRole.all').should('have.length', 0);
  cy.get('@login.all').should('have.length', 0);
  cy.then(() => expect(sign).not.to.have.been.called);
});
