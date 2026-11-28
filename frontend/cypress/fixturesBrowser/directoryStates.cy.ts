import 'cypress-axe';

const recoveryResults = () =>
  cy.get('main [data-directory-slot="directory-results"]').filter(':visible');
describe('Directory recovery states (#296)', () => {
  for (const width of [375, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      const visit = (state: string) => {
        cy.viewport(width, 900);
        cy.visit(`/en/dreps/list?s=directory-state-${state}`, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
      };
      const inspect = (state: string) => {
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
        );
        cy.injectAxe();
        cy.checkA11y('[data-directory-slot="directory-results"]', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
        });
        cy.screenshot(`directory-state-${state}-${width}-${theme}`, {
          capture: 'fullPage',
        });
      };
      it(`${width}px ${theme}: empty results retain search and can clear it`, () => {
        visit('empty');
        recoveryResults().contains('h3', 'No DReps match').should('be.visible');
        cy.get('input[type="search"]').should(
          'have.value',
          'directory-state-empty',
        );
        inspect('empty');
        recoveryResults().contains('button', 'Clear filters').click();
        cy.location('search').should('not.contain', 's=');
        recoveryResults()
          .find('[data-testid^="drep-id-"]')
          .filter(':visible')
          .should('have.length', 1);
      });
      it(`${width}px ${theme}: outage is recoverable without changing the URL`, () => {
        visit('error');
        recoveryResults()
          .contains('h3', 'We could not load the DReps')
          .should('be.visible');
        recoveryResults()
          .contains('button', 'Try again', { timeout: 15000 })
          .should('not.be.disabled');
        inspect('error');
        cy.intercept('GET', '**/dreps?*', {
          fixture: 'drepresexample.json',
        }).as('retry');
        recoveryResults().contains('button', 'Try again').click();
        cy.wait('@retry');
        recoveryResults()
          .find('[data-testid^="drep-id-"]')
          .filter(':visible')
          .should('have.length.greaterThan', 0);
        cy.location('search').should('contain', 's=directory-state-error');
      });
      it(`${width}px ${theme}: stale rows stay with provenance and a check action`, () => {
        visit('stale');
        recoveryResults().contains('Data may be stale').should('be.visible');
        recoveryResults().contains('Epoch 500').should('be.visible');
        recoveryResults().find('time[datetime]').should('be.visible');
        recoveryResults()
          .find('[data-testid^="drep-id-"]')
          .filter(':visible')
          .should('have.length', 10);
        inspect('stale');
        cy.intercept('GET', '**/dreps?*', {
          fixture: 'drepresexample.json',
        }).as('check');
        recoveryResults().contains('button', 'Check again').click();
        cy.wait('@check');
      });
      it(`${width}px ${theme}: names warning starts at half, without hiding IDs`, () => {
        visit('names5');
        recoveryResults()
          .contains('Names and pictures could not be loaded')
          .should('be.visible');
        recoveryResults()
          .find('[data-testid^="drep-id-"]')
          .filter(':visible')
          .first()
          .within(() => {
            cy.contains('Name not loaded').should('be.visible');
            cy.contains('drep1y2200').should('be.visible');
          });
        inspect('names');
        visit('names4');
        recoveryResults().should(
          'not.contain.text',
          'Names and pictures could not be loaded',
        );
        recoveryResults()
          .find('[data-testid^="drep-id-"]')
          .filter(':visible')
          .first()
          .contains('Name not loaded')
          .should('be.visible');
      });
    }
  }

  it('next-page navigation replaces old rows while the server response is delayed', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/list?s=directory-layout-fixture');
    cy.intercept('GET', '**/dreps/list?*', (req) => {
      req.continue((res) => {
        res.setDelay(1500);
      });
    });
    recoveryResults().contains('button', 'Next').click();
    recoveryResults().contains('Loading page 2…').should('be.visible');
    recoveryResults().find('[data-testid^="drep-id-"]').should('not.exist');
    recoveryResults()
      .find('[data-testid^="drep-id-"]')
      .filter(':visible')
      .should('have.length', 4);
  });
});

export {};
