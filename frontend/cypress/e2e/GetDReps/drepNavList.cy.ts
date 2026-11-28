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

  it('shows a What is a DRep? CTA on the list heading row', () => {
    cy.visit('/en/dreps/list');

    // Query the streamed frame afresh on each retry instead of keeping an H1
    // from a loading frame that hydration can replace.
    cy.get('[data-directory-frame] > header').should(($header) => {
      expect($header).to.be.visible;
      expect($header.find('h1')).to.be.visible;
      expect($header.find('h1')).to.contain.text('DReps');
      expect($header.find('a[href="/en/dreps"]')).to.be.visible;
      expect($header.find('a[href="/en/dreps"]')).to.contain.text(
        'What is a DRep?',
      );
    });
  });

  it('follows What is a DRep? back to the overview', () => {
    cy.visit('/en/dreps/list');

    cy.contains('a', 'What is a DRep?').click();

    cy.location('pathname').should('eq', '/en/dreps');
  });
});
