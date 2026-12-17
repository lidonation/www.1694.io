import F from '../../../src/tests/lib/cardano/cslFixtures.json';
import { textFits } from '../../support/textFits';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import ja from '../../../messages/ja.json';
import zh from '../../../messages/zh.json';

const capture = Cypress.expose('weblateCapture') === true;
for (const width of capture ? [375, 1280] : [375]) {
  for (const [locale, messages] of Object.entries(
    capture ? { en } : { en, de, sw, vi, ja, zh },
  )) {
    it(`${locale}: sign-in and local-signing copy fits at ${width}px without English fallback`, () => {
      cy.viewport(width, 900);
      cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
      cy.intercept('POST', '**/auth/cardano-signer/challenge', {
        challengeId: '21ad55eb-5d15-4ae3-a447-35451321e033',
        stakeAddress: F.addresses.rewardBech32,
        dataHex: 'abcd',
        expiresAt: '2099-01-01T00:00:00.000Z',
        networkId: 0,
      }).as('signingData');
      (capture ? cy.weblateVisit : cy.visit)(`/${locale}`, {
        onBeforeLoad(win) {
          win.cardano = {};
        },
      });
      cy.wait('@firstEpoch', { timeout: 30000 });
      cy.get('header button')
        .filter(`[aria-label="${messages.walletMenu.wallet}"]`)
        .filter(':visible')
        .click();
      cy.contains(
        '[role="menuitem"]',
        messages.votingCenter.roleAccess.menu,
      ).click();
      cy.contains(
        '[role="menuitem"][data-role="stakeholder"]',
        messages.votingCenter.roleAccess.stakeholder,
      ).click();
      cy.contains(
        '[role="dialog"]',
        messages.walletSignIn.noWalletTitle,
      ).should('be.visible');
      textFits();
      if (capture) cy.weblate('wallet-sign-in');
      else cy.get('[role="dialog"]').screenshot(`${locale}-wallet-sign-in-375`);
      cy.contains('[role="tab"]', 'CardanoSigner').click();
      cy.contains('button', messages.walletSignIn.accountOnly).click();
      cy.contains('label', messages.cardanoSigner.address).should('be.visible');
      cy.contains('[role="dialog"]', messages.cardanoSigner.badge).should(
        'be.visible',
      );
      textFits();
      if (locale !== 'en') {
        cy.get('[role="dialog"]').should(
          'not.contain.text',
          en.cardanoSigner.description,
        );
        cy.get('[role="dialog"]').should(
          'not.contain.text',
          en.walletSignIn.chooseDescription,
        );
      }
      if (capture) cy.weblate('wallet-cardanosigner');
      else cy.get('[role="dialog"]').screenshot(`${locale}-cardanosigner-375`);
      cy.contains('label', messages.cardanoSigner.address)
        .parent()
        .find('input')
        .type(F.addresses.rewardBech32);
      cy.contains('button', messages.cardanoSigner.getData).click();
      cy.wait('@signingData');
      cy.contains('[role="dialog"]', messages.cardanoSigner.stepTwo).should(
        'be.visible',
      );
      cy.contains('button', messages.cardanoSigner.copyCommand).should(
        'be.visible',
      );
      textFits();
      if (locale !== 'en') {
        cy.get('[role="dialog"]').should(
          'not.contain.text',
          en.cardanoSigner.localDescription,
        );
      }
      if (capture) cy.weblate('wallet-cardanosigner-local');
      else
        cy.get('[role="dialog"]').screenshot(
          `${locale}-cardanosigner-local-375`,
        );
    });
  }
}
