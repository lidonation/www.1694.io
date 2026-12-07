import 'cypress-axe';
import {
  reviewEntityDetail as original,
  entitiesPage,
} from '../../src/tests/fixtures/reviewEntities';
import { counts } from '../../src/tests/fixtures/review';

const path = '/en/review/entities';
const detailPath = `${path}/open-ledger-tools`;
function noOverflow(width: number) {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
}
function start(theme = 'light', width = 1280) {
  cy.viewport(width, 1000);
  cy.intercept('GET', '**/entity-review/queues', { body: counts });
  cy.intercept('GET', '**/entity-review/entities?*', { body: entitiesPage }).as(
    'search',
  );
  cy.intercept('GET', '**/entity-review/entities/open-ledger-tools', {
    body: original,
  }).as('entity');
  cy.visit(detailPath, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.wait('@entity');
  cy.contains('h1', original.entity.name).should('be.visible');
}

describe('reviewer Entities (#618)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/auth/session', { statusCode: 401 });
    cy.intercept('POST', '**/auth/logout', { statusCode: 204 });
  });
  for (const theme of ['light', 'dark'])
    for (const width of [375, 1280]) {
      it(`${width}px ${theme}: rows, conditional warning, trapped focus, Escape and Keep`, () => {
        start(theme, width);
        noOverflow(width);
        cy.contains('button', 'Remove manager').click();
        cy.get('[role=dialog]:visible').within(() => {
          cy.get('h2').should('be.focused');
          cy.contains('This is the only manager').should('be.visible');
          cy.contains('anyone may claim it again').should('be.visible');
          cy.contains('button', 'Remove manager').focus();
          // This runner omits native button activation for Enter; Space is native keyboard activation.
          cy.press(Cypress.Keyboard.Keys.SPACE);
          cy.get('textarea')
            .should('have.attr', 'aria-invalid', 'true')
            .type('Raised in a dispute: the claim is wrong.');
          cy.get('[data-review-writes]').should(
            'contain',
            'The last manager was removed by Lido Nation: the profile is not claimed',
          );
        });
        noOverflow(width);
        for (let i = 0; i < 8; i++) cy.press(Cypress.Keyboard.Keys.TAB);
        cy.focused().closest('[role=dialog]').should('exist');
        cy.screenshot(`review-entities-${theme}-${width}-last-manager`, {
          capture: 'viewport',
        });
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[role=dialog]').should('not.exist');
        cy.contains('button', 'Remove manager').should('be.focused');
        cy.contains('button', 'Untie').click();
        cy.get('[role=dialog]:visible').within(() => {
          cy.contains(
            'reading the action’s metadata again will not tie it back',
          ).should('be.visible');
          cy.contains('button', 'Keep tied').click();
        });
        cy.contains('button', 'Untie').should('be.focused');
        cy.injectAxe();
        cy.checkA11y('main', { includedImpacts: ['critical', 'serious'] });
      });
    }
  it('search, open and revoke: required reason, retained failed save, then Ended', () => {
    let saved = false;
    start();
    cy.intercept('GET', '**/entity-review/entities/open-ledger-tools', (req) =>
      req.reply(
        saved
          ? {
              ...original,
              linksInForce: [],
              endedLinks: [
                {
                  ...original.linksInForce[0],
                  state: 'revoked',
                  endedBy: 'Lido Nation',
                  endedAt: '2026-12-05T12:00:00Z',
                  reason: 'Wrong attribution',
                },
              ],
            }
          : original,
      ),
    );
    cy.contains('a', 'Back to Entities').click();
    cy.wait('@search');
    cy.get('input[type=search]').type('Ledger');
    cy.contains('button', 'Search').click();
    cy.wait('@search').its('request.url').should('contain', 'q=Ledger');
    cy.contains('a', original.entity.name).click();
    let tries = 0;
    cy.intercept(
      'POST',
      '**/entity-review/entities/*/wallet-links/*/revoke',
      (req) => {
        expect(req.body).to.deep.equal({ reason: 'Wrong attribution' });
        if (tries++ === 0) req.reply({ statusCode: 500 });
        else {
          saved = true;
          req.reply({ statusCode: 200, body: {} });
        }
      },
    ).as('revoke');
    cy.contains('button', 'Revoke').click();
    cy.get('[role=dialog]:visible').within(() => {
      cy.contains('button', 'Revoke link').click();
      cy.get('textarea')
        .should('have.attr', 'aria-invalid', 'true')
        .type('Wrong attribution');
      cy.get('[data-review-writes]').should('contain', 'Wrong attribution');
      cy.contains('button', 'Revoke link').click();
      cy.wait('@revoke');
      cy.contains('Your change was not saved').should('be.visible');
      cy.get('textarea').should('have.value', 'Wrong attribution');
      cy.contains('button', 'Revoke link').click();
    });
    cy.wait('@revoke');
    cy.contains('Link revoked').should('be.visible');
    cy.contains('h2', 'Wallet links in force (0)').should('be.visible');
    cy.contains('h2', 'Ended').should('be.visible');
    cy.contains('Revoked by Lido Nation, 5 December 2026').should('be.visible');
  });
  for (const route of [path, detailPath])
    it(`${route}: off-list session gets not found`, () => {
      cy.intercept('GET', '**/entity-review/queues', { statusCode: 404 });
      cy.visit(route);
      cy.get('[data-system-page=not-found]').should('be.visible');
      cy.contains('h1', 'Open Ledger Tools').should('not.exist');
    });
});
