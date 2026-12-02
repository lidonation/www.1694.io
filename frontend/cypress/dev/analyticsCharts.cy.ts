/// <reference types="cypress" />

describe('shared analytics chart card', () => {
  for (const width of [375, 768, 1280, 1536]) {
    it(`fits and reads in both themes at ${width}px`, () => {
      cy.viewport(width, 1000);
      cy.visit('/en/dev/analytics-charts');
      cy.get('[data-charts-ready=true]').should('exist');
      cy.get('[data-chart-svg]').should('have.length', 10);
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      for (const theme of ['light', 'dark']) {
        cy.get(`[data-chart-theme="${theme}"]`).within(() => {
          cy.get('[data-chart-card]')
            .first()
            .within(() => {
              cy.get('[role="group"]').focus().type('{rightarrow}{end}');
              cy.get('[data-testid="chart-reading"]').should(
                'contain',
                'Epoch 671',
              );
              cy.get('[data-testid="chart-live"]')
                .invoke('text')
                .then((text) =>
                  cy
                    .get('[data-testid="chart-reading"]')
                    .should('have.text', text),
                );
              cy.get('[role="group"]').type('{home}{esc}');
              cy.get('[data-testid="chart-reading"]').should('have.text', '');
            });
          cy.get('[data-chart-kind="bars"]').within(() => {
            cy.get('[data-bar-from]').should(
              'have.length',
              width < 768 ? 13 : 73,
            );
            if (width < 768)
              cy.contains('Each bar is 6 epochs (30 days)').should(
                'be.visible',
              );
            cy.get('[data-chart-svg]').then((svg) => {
              const max = Number(svg.attr('data-max'));
              expect(max).to.be.greaterThan(width < 768 ? 200000000 : 30000000);
              svg.find('[data-chart-bar]').each((_, rect) => {
                expect(Number(rect.getAttribute('y'))).to.be.at.least(14);
              });
            });
          });
          cy.get('button[aria-label="About Treasury balance"]').click();
          cy.get('[role="dialog"]')
            .should('be.visible')
            .within(() => {
              cy.contains('a', 'Definitions').should(
                'have.attr',
                'href',
                '#definitions',
              );
              cy.contains('button', 'Close').click();
            });
          cy.screenshot(`analytics-${theme}-${width}`, { capture: 'viewport' });
        });
      }
      cy.get('[data-chart-theme="light"]')
        .contains('button', 'Try again')
        .click();
      cy.contains('This chart could not be loaded').should('not.exist');
      cy.contains('button', 'Show tables').click();
      cy.get('[data-chart-theme="light"] [data-chart-card]')
        .first()
        .within(() => {
          cy.contains('button', 'Show all 73 epochs').click();
          cy.get('table tbody tr').should('have.length', 73);
          if (width < 768) cy.get('ul li').first().should('contain', '671');
        });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
    });
  }
  it('pointer and touch readings stay above the plot on a phone', () => {
    cy.viewport(375, 850);
    cy.visit('/en/dev/analytics-charts');
    cy.get('[data-charts-ready=true]').should('exist');
    cy.get('[data-chart-card]')
      .first()
      .within(() => {
        cy.get('[role="group"]').trigger('pointermove', {
          clientX: 200,
          pointerType: 'mouse',
          eventConstructor: 'PointerEvent',
        });
        cy.get('[data-testid="chart-reading"]').should('not.be.empty');
        cy.get('[role="group"]').trigger('pointerdown', {
          clientX: 250,
          pointerType: 'touch',
          eventConstructor: 'PointerEvent',
        });
        cy.get('[data-testid="chart-reading"]').then((reading) =>
          cy
            .get('[data-chart-svg]')
            .then((svg) =>
              expect(reading[0].getBoundingClientRect().bottom).to.be.at.most(
                svg[0].getBoundingClientRect().top,
              ),
            ),
        );
      });
  });
});
