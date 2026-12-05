import 'cypress-axe';
import { fixtureStake, stubAccountReads } from '../support/accountFixtures';
const code = '1694-claim-ABCD-EFGH';
const route = '/en/dev/entity-claim';
describe('Private entity claim', () => {
  it('keeps the entity through the sign-in prompt and session restoration', () => {
    cy.intercept('GET', 'http://127.0.0.1:19650/**', []);
    stubAccountReads();
    cy.intercept('POST', '**/auth/logout', { statusCode: 204 });
    cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/entities/*/me', {
      state: 'not_signed_in',
      claimPending: false,
    });
    cy.visit(route, {
      onBeforeLoad(win) {
        win.localStorage.clear();
        win.sessionStorage.clear();
      },
    });
    cy.contains('h1', 'Claim this profile').should('be.visible');
    cy.contains('button', 'Sign in').click();
    cy.get('[role=dialog]').should('be.visible');
    cy.location('pathname').should('equal', route);
    cy.intercept('GET', '**/auth/session', {
      stakeKey: fixtureStake,
      loginMethod: 'cardano_signer',
      expiresAt: '2030-01-01T00:00:00Z',
    });
    cy.intercept('GET', '**/entities/*/me', {
      state: 'no_claim',
      claimPending: false,
    });
    cy.intercept('POST', '**/entities/*/claims/code', {
      code,
      expiresAt: '2030-01-01T00:00:00Z',
    });
    cy.reload();
    cy.contains('code', code, { timeout: 20000 }).should('be.visible');
    cy.contains('Kijani Labs').should('exist');
    cy.location('pathname').should('equal', route);
  });

  for (const width of [375, 1280])
    for (const theme of ['light', 'dark'])
      it(`retains review and recovery at ${width} ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.intercept('GET', 'http://127.0.0.1:19650/**', []);
        stubAccountReads();
        cy.intercept('GET', '**/auth/session', {
          stakeKey: fixtureStake,
          loginMethod: 'cardano_signer',
          expiresAt: '2030-01-01T00:00:00Z',
        });
        cy.intercept('GET', '**/entities/*/me', {
          state: 'no_claim',
          claimPending: false,
        });
        cy.intercept('POST', '**/entities/*/claims/code', {
          code,
          expiresAt: '2030-01-01T00:00:00Z',
        });
        cy.intercept('POST', '**/entities/*/claims', {
          statusCode: 503,
          body: {},
        }).as('send');
        cy.visit(route, {
          onBeforeLoad(win) {
            win.sessionStorage.clear();
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.contains('code', code, { timeout: 20000 }).should('be.visible');
        cy.get('input[name=name]').type('Ada');
        cy.get('input[name=role]').type('Director');
        cy.get('input[name=email]').type('ada@example.org');
        cy.get('input[name=publishedCodeUrl]').type(
          'https://example.org/proof',
        );
        cy.get('[role=checkbox]').click();
        cy.contains('button', 'Review claim').click();
        cy.contains('h2', 'Review and send').should('be.focused');
        cy.contains('ada@example.org').should('be.visible');
        cy.injectAxe();
        cy.checkA11y('form');
        cy.contains('button', 'Send claim').click();
        cy.wait('@send');
        cy.contains('could not confirm that your claim was sent').should(
          'be.visible',
        );
        cy.reload();
        cy.contains('button', 'Send claim').should('be.visible');
        cy.contains('ada@example.org').should('be.visible');
        cy.get('form').then(($form) =>
          expect($form[0].scrollWidth).to.be.at.most($form[0].clientWidth),
        );
        cy.screenshot(`entity-claim-${width}-${theme}`, {
          capture: 'viewport',
        });
      });
});
