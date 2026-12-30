import 'cypress-axe';
import { motionSettled, wcagAaScan } from '../../support/axe';
import { headingViolations } from '../../support/headingHierarchy';
import { setThemePreference } from '../../support/accountFixtures';
import work from '../../fixtures/entity-body-of-work.json';

const page = '/en/cardano-treasury-funded-entities/kijani-labs/body-of-work';
const row = '[data-work-row]';

describe('body of work tab (#891)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/entities/kijani-labs/body-of-work', { body: work });
  });

  for (const width of [390, 899, 900, 1440])
    for (const theme of ['light', 'dark'] as const)
      it(`${width} px, ${theme}: no overflow, no accessibility violation`, () => {
        cy.viewport(width, 900);
        cy.visit(page, {
          onBeforeLoad: (win) => setThemePreference(win, theme),
        });
        cy.get(row).should('have.length', 8);
        cy.document().then((doc) => {
          expect(headingViolations(doc.querySelector('main')!)).to.deep.equal(
            [],
          );
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        });
        // One markup: table rows from 900 px, stacked blocks below.
        cy.get(row)
          .first()
          .should('have.css', 'display', width < 900 ? 'flex' : 'table-row');
        cy.get(`${row}:visible`).should('have.length', width < 768 ? 5 : 8);
        cy.injectAxe();
        motionSettled();
        cy.checkA11y('main', wcagAaScan);
      });

  it('shows the rest of the rows on a phone, and moves focus to the first', () => {
    cy.viewport(390, 900);
    cy.visit(page);
    cy.contains('button', 'Show all 8').click();
    cy.get(`${row}:visible`).should('have.length', 8);
    cy.focused().should('have.attr', 'data-row', '5');
  });

  it('filters by a source, and reads out a week from the keyboard', () => {
    cy.viewport(1440, 900);
    cy.visit(page);
    cy.contains('button', 'Amaru').click();
    cy.get(row).should('have.length', 1);
    cy.get('[data-work-section="work"] input[type="range"]')
      .focus()
      .type('{leftArrow}');
    cy.get('[data-work-reading]').should('contain', 'Week of 14 December 2026');
  });
});
