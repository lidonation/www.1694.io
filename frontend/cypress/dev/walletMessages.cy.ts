import { textFits } from '../support/textFits';
import F from '../../src/tests/lib/cardano/cslFixtures.json';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import ja from '../../messages/ja.json';
import zh from '../../messages/zh.json';

for (const [locale, messages] of Object.entries({ en, de, sw, vi, ja, zh })) {
  it(`${locale}: delegation review, offline signing and results fit at 375px`, () => {
    cy.viewport(375, 900);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
    cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/auth/oauth/providers*', []);
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
      ...F.protocol,
      key_deposit: '3500000',
    });
    cy.intercept('GET', '**/voters/*/delegation', {});
    cy.intercept('GET', '**/dreps/*/voter', {
      metadata: { json_metadata: { body: { givenName: 'Ada Lovelace' } } },
    });
    cy.visit(`/${locale}/dev/delegation`);
    cy.get('[data-delegation-ready=true]').should('exist');
    cy.contains('button', /^deposit$/).click();
    cy.contains('button', messages.delegationReview.continue).should(
      'not.be.disabled',
    );
    textFits();
    cy.get('[role="dialog"]').screenshot(`${locale}-delegation-review-375`);
    cy.contains('button', messages.delegationReview.cancel).click();
    cy.contains('button', /^signer$/).click();
    cy.contains('button', messages.delegationReview.continue)
      .should('not.be.disabled')
      .click();
    cy.contains(
      '[role="dialog"]',
      messages.delegationReview.signerSession,
    ).should('be.visible');
    textFits();
    cy.contains('button', messages.delegationReview.offlineSign).click();
    cy.contains(
      '[role="dialog"]',
      messages.delegationReview.uploadTitle,
    ).should('be.visible');
    textFits();
    cy.get('[role="dialog"]').screenshot(`${locale}-delegation-offline-375`);
    cy.contains('button', messages.delegationReview.back).click();
    cy.contains('button', messages.delegationReview.cancel).click();
    for (const status of ['declined', 'submitted', 'confirmed', 'timedOut']) {
      cy.contains('button', new RegExp(`^${status}$`)).click();
      textFits();
      cy.get('[role="dialog"]').screenshot(
        `${locale}-delegation-${status}-375`,
      );
      cy.contains('button', messages.transactionResult.close).click();
    }
    cy.get('output').should('have.text', '0');
  });
}
