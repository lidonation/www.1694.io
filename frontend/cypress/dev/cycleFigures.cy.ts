import 'cypress-axe';
describe('Cycle figures', () => {
  for (const width of [375, 768, 1024, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: collapse, tables, card-width monthly layout and greyscale`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/dev/cycle-figures');
        cy.get('html').invoke('attr', 'data-theme', theme);
        const toggle = '[data-slot="collapsible-trigger"]';
        cy.get(toggle).should('have.attr', 'aria-controls');
        if (width < 768) {
          cy.get(toggle).should('have.attr', 'aria-expanded', 'false').click();
          cy.get(toggle).should('have.attr', 'aria-expanded', 'true');
        }
        cy.get('[data-cycle-chart="steps"]').should('be.visible');
        cy.location('search').should('equal', '');
        cy.get('[data-cycle-chart="monthly"]').then((card) => {
          const columns = card[0].getBoundingClientRect().width - 42 >= 480;
          cy.wrap(card)
            .find('[data-month-columns]')
            .should(columns ? 'be.visible' : 'not.be.visible');
          cy.wrap(card)
            .find('[data-month-rows]')
            .should(columns ? 'not.be.visible' : 'be.visible');
        });
        cy.get('[data-cycle-figures]').invoke('css', 'filter', 'grayscale(1)');
        cy.injectAxe();
        cy.checkA11y('[data-cycle-figures]');
        cy.get(
          'button[aria-label="Show as a table: Where proposals dropped out"]',
        ).click();
        cy.get('[data-cycle-chart="steps"] table')
          .should('be.visible')
          .and('contain', '194');
        cy.get('[data-cycle-chart="steps"] [data-cycle-marks]').should(
          'not.exist',
        );
        cy.checkA11y('[data-cycle-figures]');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`cycle-figures-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
    }
  }
});
