const stake =
  'stake_test1uz9jrppy446d7fwntsh23cy55nzutt4jew6yysvnx9tfxycvf2lft';
const challengeId = '21ad55eb-5d15-4ae3-a447-35451321e033';
const response = JSON.stringify({
  COSE_Sign1_hex: '84ab',
  COSE_Key_hex: 'a4ab',
});
for (const width of [375, 768, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`CardanoSigner ${width}px ${theme}`, () => {
      it('copies local signing data, handles rejection, signs in and restores the cookie session', () => {
        cy.viewport(width, 900);
        cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
        cy.intercept('GET', '**/auth/oauth/providers*', []);
        cy.intercept('GET', '**/voters/*/delegation', {});
        cy.intercept('GET', '**/dreps/*/claimed-profiles', []);
        cy.intercept('GET', '**/dreps/*/profile-data', {
          walletBalance: '0',
          isDrep: false,
        });
        cy.intercept('GET', '**/misc/stake-addr/*/payment', []);
        cy.intercept('POST', '**/auth/cardano-signer/challenge', {
          challengeId,
          stakeAddress: stake,
          dataHex: 'abcd',
          expiresAt: '2099-01-01T00:00:00.000Z',
          networkId: 0,
        }).as('challenge');
        let requests = 0;
        let signedIn = false;
        const session = {
          stakeKey: stake,
          loginMethod: 'cardano_signer',
          expiresAt: '2099-01-01T00:00:00.000Z',
        };
        cy.intercept('GET', '**/auth/session', (req) =>
          req.reply(
            signedIn ? { body: session } : { statusCode: 401, body: {} },
          ),
        ).as('session');
        cy.intercept('POST', '**/auth/logout', (req) => {
          signedIn = false;
          req.reply({ success: true });
        }).as('logout');
        cy.intercept('POST', '**/auth/login', (req) => {
          expect(req.body).to.include({
            method: 'cardano_signer',
            stakeKey: stake,
            signature: '84ab',
            signatureKey: 'a4ab',
            challengeId,
            rememberMe: width === 375,
          });
          expect(req.body).not.to.have.property('file');
          expect(req.body).not.to.have.property('expiresIn');
          requests++;
          signedIn = requests > 1;
          req.reply(
            requests === 1
              ? { statusCode: 401, body: { code: 'invalid_signature' } }
              : { session, user: {} },
          );
        }).as('login');
        cy.visit('/en', {
          onBeforeLoad(win) {
            win.cardano = {};
            win.localStorage.setItem('loginToken1694', 'obsolete-token');
            win.localStorage.setItem('theme', theme);
            cy.stub(win.navigator.clipboard, 'writeText').as('copy').resolves();
          },
        });
        cy.wait('@firstEpoch', { timeout: 30000 });
        cy.document().then((doc) => {
          doc.documentElement.setAttribute('data-theme', theme);
          doc.documentElement.classList.toggle('dark', theme === 'dark');
        });
        cy.get('header button[aria-label="Wallet"]').filter(':visible').click();
        cy.contains('[role="menuitem"]', 'Connect wallet').click();
        cy.contains('[role="tab"]', 'CardanoSigner').click();
        cy.contains(
          'label',
          'Keep me signed in on this device for two weeks',
        ).should('be.visible');
        if (width === 375) {
          cy.get('[role="checkbox"]').focus();
          cy.press(Cypress.Keyboard.Keys.SPACE);
        }
        cy.get('[role="checkbox"]').should(
          'have.attr',
          'aria-checked',
          width === 375 ? 'true' : 'false',
        );
        cy.get('[role="dialog"]')
          .should('have.length', 1)
          .and(($d) => {
            expect($d[0].getBoundingClientRect().width).to.be.at.most(
              width === 375 ? 343 : 480,
            );
          });
        cy.contains('label', 'Stake address')
          .invoke('attr', 'for')
          .then((id) => cy.get(`#${CSS.escape(id!)}`).type(stake));
        cy.contains('button', 'Get signing data').click();
        cy.wait('@challenge');
        cy.contains('h3', '2. Sign locally').should('be.focused');
        cy.contains('button', 'Copy command').click();
        cy.get('@copy').should(
          'have.been.calledWithMatch',
          '--data-hex "abcd"',
        );
        cy.contains('Command copied').should('be.visible');
        cy.screenshot(`cardanosigner-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.get('input[type="file"]').should('not.exist');
        cy.contains('label', 'CardanoSigner JSON response')
          .invoke('attr', 'for')
          .then((id) =>
            cy
              .get(`#${CSS.escape(id!)}`)
              .type(response, { parseSpecialCharSequences: false }),
          );
        cy.contains('button', 'Sign in with CardanoSigner').click();
        cy.wait('@login');
        cy.contains('The signature could not be verified').should('be.visible');
        cy.contains('button', 'Sign in with CardanoSigner').click();
        cy.wait('@login');
        cy.get('[role="dialog"]').should('not.exist');
        cy.contains('You are signed in').should('be.visible');
        cy.location('pathname').should('eq', '/en');
        cy.window().then((win) => {
          expect(win.localStorage.getItem('active_provider')).to.equal(
            JSON.stringify('cardano_signer'),
          );
          expect(win.localStorage.getItem('loginToken1694')).to.be.null;
          expect(win.sessionStorage.getItem('loginToken1694')).to.be.null;
          expect(JSON.stringify(win.localStorage)).not.to.contain('84ab');
          expect(JSON.stringify(win.localStorage)).not.to.contain(
            'COSE_Sign1_hex',
          );
        });
        cy.reload();
        cy.get('header button[aria-label="Wallet, connected"]')
          .filter(':visible')
          .should('be.visible');
        cy.then(() => expect(requests).to.equal(2));
        cy.get('[data-wallet-trigger]').filter(':visible').click();
        cy.contains('[role=menu]', 'Signed in with a login file').should(
          'be.visible',
        );
        cy.get('[role=menu] [role=menuitem]')
          .last()
          .should('have.text', 'Sign out')
          .click();
        cy.wait('@logout');
        cy.get('[data-wallet-trigger]')
          .filter(':visible')
          .should('have.attr', 'aria-label', 'Wallet')
          .click();
        cy.contains('[role=menuitem]', 'Connect wallet').should('be.visible');
        cy.reload();
        cy.get('header button[aria-label="Wallet"]')
          .filter(':visible')
          .should('be.visible');
      });
    });
  }
}
