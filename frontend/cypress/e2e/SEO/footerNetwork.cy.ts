import { bech32 } from 'bech32';
import { stubAccountReads } from '../../support/accountFixtures';

const path = '/en/dreps';
const hydrationError =
  /(?:hydration|hydrat(?:e|ed|ing)|Minified React error #(?:418|419|421|422|423|425)\b)/i;
const backend = () => Cypress.expose('backendUrl') as string;
const network = () => Cypress.expose('footerNetwork');

function assertLabel() {
  const prefix = 'Current balance · Cardano ';
  const mainnet = network() === 'mainnet';
  cy.get('footer').should(($footer) => {
    const text = $footer[0].innerText;
    expect(text).to.include(`${prefix}${mainnet ? 'mainnet' : 'Preview'}`);
    expect(text).not.to.include(`${prefix}${mainnet ? 'Preview' : 'mainnet'}`);
  });
}

it('shows only the deployment balance label in the prerendered document before hydration', () => {
  // Leave styles and HTML alone, but prevent Next from loading React.
  cy.intercept('GET', '**/_next/static/**/*.js', {
    forceNetworkError: true,
  }).as('clientScript');
  cy.visit(path);
  cy.wait('@clientScript');
  assertLabel();
});

for (const connected of [false, true]) {
  for (const direct of [true, false]) {
    it(`keeps the deployment label on ${direct ? 'direct' : 'client'} entry with ${connected ? 'a restored wallet session' : 'no wallet session'}`, () => {
      const reports: string[] = [];
      cy.intercept(
        'GET',
        `${backend()}/footer/platform-wallet/*`,
        (request) => {
          expect(new URL(request.url).pathname).to.match(
            new RegExp(`/footer/platform-wallet/${network()}$`),
          );
          request.reply({
            network: network(),
            address: null,
            balance: {
              state: 'available',
              value: '1000000',
              observedAt: '2026-12-17T00:00:00Z',
            },
            sponsorship: { state: 'unavailable' },
          });
        },
      ).as('footerWallet');
      if (connected) {
        stubAccountReads();
        const mainnet = network() === 'mainnet';
        const stakeKey = bech32.encode(
          mainnet ? 'stake' : 'stake_test',
          bech32.toWords(
            Uint8Array.from([mainnet ? 0xe1 : 0xe0, ...Array(28).fill(2)]),
          ),
        );
        cy.intercept('GET', `${backend()}/auth/session`, {
          stakeKey,
          loginMethod: 'cardano_signer',
          expiresAt: '2099-01-01T00:00:00Z',
        }).as('walletSession');
      }
      cy.intercept('GET', `${backend()}/auth/oauth/providers*`, []);
      cy.visit(direct ? path : '/en/feedback/updates', {
        onBeforeLoad(win) {
          function record(value: unknown) {
            const message = String(value);
            if (hydrationError.test(message)) reports.push(message);
          }
          win.addEventListener('error', (event) =>
            record(event.error ?? event.message),
          );
          for (const method of ['error', 'warn'] as const) {
            const original = win.console[method].bind(win.console);
            Cypress.sinon
              .stub(win.console, method)
              .callsFake((...args: unknown[]) => {
                args.forEach(record);
                original(...args);
              });
          }
        },
      });
      cy.wait('@footerWallet');
      if (connected) cy.wait('@walletSession');
      cy.get('[data-testid="header-wallet-button"]').should(
        'have.attr',
        'aria-label',
        connected ? 'Wallet, connected' : 'Wallet',
      );
      assertLabel();
      if (!direct) {
        cy.window().as('initialWindow', { type: 'static' });
        cy.get(`footer a[href="${path}"]`).click();
        cy.location('pathname').should('equal', path);
        cy.get('@initialWindow').then((initialWindow) =>
          cy.window().should('equal', initialWindow),
        );
        assertLabel();
      }
      cy.contains('footer dd', '1 ADA').should('be.visible');
      cy.then(() =>
        expect(reports, 'React hydration reports').to.deep.equal([]),
      );
    });
  }
}
