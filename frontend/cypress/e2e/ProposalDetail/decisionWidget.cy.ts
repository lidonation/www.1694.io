import 'cypress-axe';
import { stubSignedOutProposalReads } from '../../support/proposalStubs';

describe('Group decisions and immutable API results (#385)', () => {
  beforeEach(() => {
    stubSignedOutProposalReads();
    cy.intercept(
      'GET',
      /\/actions-proposals\/20[1-9]\/poll\/tally$/,
      (request) => request.continue(),
    );
    cy.intercept('GET', '**/actions-proposals/freshness?*', { stale: false });
    cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
      proposals: 0,
      funded_proposals: 0,
      completed_proposals: 0,
    });
  });
  for (const width of [320, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`states, keyboard and reflow at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        const visit = (id: string) =>
          cy.visit(`/en/cardano-governance-proposals/${id}?view=responses`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
        visit('201');
        cy.get('[data-slot="decision"]').as('decision');
        cy.get('@decision').should('contain.text', 'Counted so far');
        cy.get('@decision')
          .should('contain.text', '62.5000%')
          .and('contain.text', '12.5000%');
        cy.get('@decision').contains('Withdrawn').should('be.visible');
        cy.get('@decision').find('h2').should('have.text', 'DRep poll');
        cy.get('@decision').then(($el) => {
          for (const element of [
            $el[0],
            ...$el[0].querySelectorAll('table,td,th'),
          ])
            expect(element.scrollWidth, element.tagName).to.be.at.most(
              element.clientWidth + 1,
            );
        });
        cy.get('@decision').contains('button', 'See each DRep').focus();
        cy.press(Cypress.Keyboard.Keys.SPACE);
        cy.get('@decision').contains('Withdrawn').should('not.exist');
        cy.injectAxe();
        cy.checkA11y('[data-slot="decision"]');
        cy.screenshot(`decision-${width}-${theme}`, { capture: 'viewport' });
        for (const [id, text] of [
          ['202', 'Closed · final result'],
          ['203', 'Closed · result pending'],
          ['204', 'could not be loaded'],
          ['205', 'No DRep poll'],
          ['206', 'DAO member vote'],
          ['207', 'How Amaru decided'],
          ['208', 'Operating Group decision'],
          ['209', 'Not imported yet'],
        ]) {
          visit(id);
          cy.get('[data-slot="decision"]').should('contain.text', text);
          if (id === '203') {
            cy.get('[data-slot="decision"]').should('not.contain.text', '%');
            cy.get('[data-testid="poll-bar"]').should('not.exist');
          }
          if (['206', '207', '208'].includes(id)) {
            cy.get('[data-testid="poll-bar"]').should('not.exist');
            cy.contains('Responses by DRep').should('not.exist');
          }
          if (id === '206') {
            cy.contains('38').should('exist');
            cy.contains('83%').should('exist');
            cy.contains('DAO’s own figures').should('exist');
          }
          cy.injectAxe();
          cy.checkA11y('[data-slot="decision"]');
        }
      });
    }
});
