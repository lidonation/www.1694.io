import 'cypress-axe';
import { stubSignedOutProposalReads } from '../../support/proposalStubs';

describe('Off-chain proposal frame (#383)', () => {
  beforeEach(() => {
    stubSignedOutProposalReads();
    cy.intercept('GET', '**/actions-proposals/20/poll/tally', {
      statusCode: 404,
      body: {},
    });
    cy.intercept('GET', '**/actions-proposals/freshness?*', {
      stale: true,
      final: false,
    });
    cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
      proposals: 4,
      funded_proposals: 2,
      completed_proposals: 1,
    });
  });
  for (const width of [320, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`reads safely at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/cardano-governance-proposals/20', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('article[data-proposal-state="found"] h1')
          .should('have.length', 1)
          .and('contain', 'Libraries for all');
        cy.get('[data-slot="proposal-body"] h4').should('contain', 'Heading');
        cy.get('[data-slot="proposal-body"] img').should('not.exist');
        cy.contains('No DRep poll has been published').should('be.visible');
        cy.get('article[data-proposal-state] a')
          .contains('Safe source')
          .should('have.attr', 'target', '_blank');
        cy.get('article[data-proposal-state]').then(($article) =>
          expect($article[0].scrollWidth).to.be.at.most(
            $article[0].clientWidth,
          ),
        );
        cy.get('nav[aria-label="On this page"]').should(
          width >= 1536 ? 'be.visible' : 'not.be.visible',
        );
        cy.get('[data-slot="source-stack"]').should(($column) => {
          if (width >= 1024)
            expect(
              Math.round($column[0].getBoundingClientRect().width),
            ).to.equal(width >= 1536 ? 416 : 300);
        });
        cy.injectAxe();
        cy.checkA11y('article[data-proposal-state]');
        if (width === 1280)
          cy.screenshot(`proposal-production-${theme}`, {
            capture: 'viewport',
          });
      });
    }
  it('distinguishes upstream failure from missing and repeats the request on Try again', () => {
    cy.intercept('GET', '**/actions-proposals/503', {
      fixture: 'proposal-detail.json',
    }).as('retry');
    cy.visit('/en/cardano-governance-proposals/503', {
      failOnStatusCode: false,
    });
    cy.contains('This proposal could not be loaded').should('be.visible');
    cy.contains('button', 'Try again').click();
    cy.wait('@retry');
    cy.contains('h1', 'Libraries for all').should('be.visible');
    cy.request({
      url: '/en/cardano-governance-proposals/404',
      failOnStatusCode: false,
    })
      .its('status')
      .should('equal', 404);
  });
  it('old bookmarks redirect once to the canonical destination', () => {
    cy.request({ url: '/en/proposals/20', followRedirect: false }).then(
      (response) => {
        expect(response.status).to.equal(308);
        expect(String(response.headers.location)).to.contain(
          '/en/cardano-governance-proposals/20',
        );
      },
    );
  });
});
