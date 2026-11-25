describe('DRep nav opens the list, list links back to overview (issue 232)', () => {
  it('routes the desktop DReps nav entry to the list page', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps');

    cy.get('header nav a[href="/en/dreps/list"]')
      .should('be.visible')
      .and('contain.text', 'DReps')
      .and('have.attr', 'href', '/en/dreps/list');
    cy.get('header nav a[href="/en/dreps/list"]').click();

    cy.location('pathname').should('eq', '/en/dreps/list');
  });

  it('routes the mobile DReps nav entry to the list page', () => {
    cy.viewport('iphone-x');
    cy.visit('/en/dreps', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
      },
    });
    cy.get('header button[aria-label="Theme: Dark"]').should('exist');

    cy.get('.header-mobile-trigger button').should('be.visible').click();
    cy.get('[role="dialog"] nav a[href="/en/dreps/list"]')
      .should('be.visible')
      .and('have.attr', 'href', '/en/dreps/list');
    cy.get('[role="dialog"] nav a[href="/en/dreps/list"]').click();

    cy.location('pathname').should('eq', '/en/dreps/list');
  });

  it('shows a Learn about DReps CTA on the list heading row', () => {
    cy.visit('/en/dreps/list');

    cy.contains('h2', 'Available DReps')
      .should('be.visible')
      .parent('section')
      .within(() => {
        cy.get('a[href="/en/dreps"]')
          .should('be.visible')
          .and('contain.text', 'Learn about DReps');
      });
  });

  it('follows Learn about DReps back to the overview', () => {
    cy.visit('/en/dreps/list');

    cy.contains('a', 'Learn about DReps').click();

    cy.location('pathname').should('eq', '/en/dreps');
  });
});
