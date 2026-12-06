import {
  fixtureStake,
  setThemePreference,
  stubAccountReads,
} from '../support/accountFixtures';

const donation = {
  reference: 'a'.repeat(64),
  transaction: 'a'.repeat(64),
  amount: '2400000000',
  date: '2026-10-03T10:00:00Z',
  epoch: 659,
  otherWallets: 1,
  state: 'named',
  name: {
    source: { entityId: 'ent_test' },
    name: 'Kijani Labs',
    id: 'ent_test',
    href: '/cardano-treasury-funded-entities/kijani-labs',
  },
  provedAt: '2026-12-03T10:00:00Z',
  method: 'signed_message_offline',
};

describe('My donations', () => {
  for (const width of [375, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: shows the account destination and all card states`, () => {
        cy.viewport(width, 1000);
        cy.intercept('GET', '**/auth/session', {
          stakeKey: fixtureStake,
          loginMethod: 'cardano_signer',
          expiresAt: '2099-01-01T00:00:00Z',
        });
        stubAccountReads();
        cy.intercept('GET', '**/donor-names/mine', [
          donation,
          {
            ...donation,
            transaction: 'b'.repeat(64),
            reference: 'b'.repeat(64),
            state: 'last_confirmed',
            provedAt: '2025-01-01T10:00:00Z',
          },
          {
            ...donation,
            transaction: 'c'.repeat(64),
            reference: 'c'.repeat(64),
            state: 'no_name',
            name: null,
            provedAt: null,
            method: null,
          },
        ]).as('mine');
        cy.visit('/en/my-donations', {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.wait('@mine');
        cy.get('h1').should('have.length', 1).and('have.text', 'My donations');
        cy.get('meta[name=robots]')
          .should('have.attr', 'content')
          .and('include', 'noindex');
        cy.get('main article').should('have.length', 3);
        cy.contains('article a', 'Kijani Labs').should('be.visible');
        cy.contains('article', 'Last confirmed')
          .contains('button', 'Prove again')
          .should('be.visible');
        cy.contains('article', 'No name')
          .contains('button', 'Add your name')
          .should('be.visible');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`my-donations-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.get('[data-testid=header-wallet-button]:visible').click();
        cy.contains('[role=menuitem]', 'My donations').should(
          'have.attr',
          'href',
          '/en/my-donations',
        );
        cy.get('@mine.all').should('have.length', 1);
      });
    }
  }
});
