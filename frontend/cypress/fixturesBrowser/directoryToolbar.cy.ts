const frame = () => cy.get('main [data-directory-frame]').filter(':visible');
const trigger = (text: string) =>
  frame().contains('[role="combobox"]', text).filter(':visible');
const choose = (current: string, option: string) => {
  trigger(current).click();
  cy.contains('[role="option"]', option).click();
};

describe('Directory search, filters and sort (#293)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/auth/governance/session', { statusCode: 401 });
  });

  it('filters, sorts and clears from the row at 1280 px without adding history', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps');
    cy.visit('/en/dreps/list?page=3');
    frame().find('[data-directory-filters="row"]').should('be.visible');
    frame().contains('button', 'Filters').should('not.be.visible');

    choose('Status: Any', 'Inactive');
    cy.location('search').should('eq', '?page=1&on_chain=inactive');
    trigger('Status: Inactive').should('be.visible');

    frame()
      .find('[data-directory-filters="row"]')
      .contains('label', 'Include retired DReps')
      .click();
    cy.location('search').should(
      'eq',
      '?page=1&on_chain=inactive&include_retired=true',
    );

    choose('Voting power, high to low', 'Votes, fewest first');
    cy.location('search').should('include', 'sort=votes&order=asc');
    trigger('Votes, fewest first').should('be.visible');

    frame()
      .find('[data-directory-filters="row"]')
      .contains('button', 'Clear filters')
      .click();
    cy.location('search').should('eq', '?page=1&sort=votes&order=asc');
    trigger('Status: Any').should('be.visible');

    cy.go('back');
    cy.location('pathname').should('eq', '/en/dreps');
  });

  it('closes a menu on Escape and returns focus to its button', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/list');
    trigger('Status: Any').focus().type('{downarrow}');
    cy.get('[role="listbox"]').should('be.visible');
    cy.focused().type('{esc}');
    cy.get('[role="listbox"]').should('not.be.visible');
    cy.focused().should('contain.text', 'Status: Any');
    cy.location('search').should('eq', '');
  });

  it('keeps the submitted Home search visible until the directory results arrive', () => {
    const query = 'directory-state-slow';
    cy.visit('/en');
    cy.intercept({ pathname: '/en/dreps/list', query: { s: query } }, (req) => {
      req.continue((res) => {
        res.setDelay(400);
      });
    });
    cy.get('form[role="search"] input').type(query);
    let lostQuery = false;
    let frameId: number;
    cy.window().then((win) => {
      const sample = () => {
        const inputs = win.document.querySelectorAll<HTMLInputElement>(
          'main input[type="search"]',
        );
        if (
          ![...inputs].some(
            (input) => input.getClientRects().length && input.value === query,
          )
        )
          lostQuery = true;
        frameId = win.requestAnimationFrame(sample);
      };
      sample();
    });
    cy.get('form[role="search"] button[type="submit"]').click();
    frame().find('.dreps-table-wrapper').should('contain.text', 'Ada Lovelace');
    cy.window().then((win) => {
      win.cancelAnimationFrame(frameId);
      expect(lostQuery, 'search stayed visible throughout navigation').to.eq(
        false,
      );
    });
  });

  it('keeps every letter and focus while slow searches are in flight', () => {
    cy.visit('/en/dreps/list');
    frame().find('input[type="search"]').should('be.visible');
    cy.intercept(
      { pathname: '/en/dreps/list', query: { _rsc: '*' } },
      (req) => {
        req.continue((res) => {
          res.setDelay(1500);
        });
      },
    );
    frame().find('input[type="search"]').focus().type('lido', { delay: 450 });
    frame()
      .find('input[type="search"]')
      .should('have.value', 'lido')
      .and('have.focus');
    cy.location('search', { timeout: 15000 }).should('include', 's=lido');
    frame()
      .find('input[type="search"]')
      .should('have.value', 'lido')
      .and('have.focus');
  });

  it('keeps a cleared and retyped query through delayed search responses', () => {
    cy.visit('/en/dreps/list');
    frame().find('input[type="search"]').should('be.visible');
    cy.intercept(
      { pathname: '/en/dreps/list', query: { _rsc: '*' } },
      (req) => {
        req.continue((res) => {
          res.setDelay(1500);
        });
      },
    );
    frame().find('input[type="search"]').type('ada');
    cy.wait(400);
    frame().find('button[aria-label="Clear search"]').click();
    frame().find('input[type="search"]').type('lido', { delay: 450 });
    frame()
      .find('input[type="search"]')
      .should('have.value', 'lido')
      .and('have.focus');
    cy.location('search', { timeout: 15000 }).should('include', 's=lido');
    frame().find('input[type="search"]').should('have.value', 'lido');
  });

  it('searches after a pause and clears with the button', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/list?page=3');
    frame().find('input[type="search"]').type('lovelace');
    cy.location('search').should('eq', '?page=1&s=lovelace');
    frame()
      .find('[data-directory-filters="row"]')
      .contains('button', 'Clear filters')
      .should('be.visible');
    frame().find('button[aria-label="Clear search"]').click();
    cy.location('search').should('eq', '?page=1');
    frame()
      .find('input[type="search"]')
      .should('have.value', '')
      .and('have.focus');
  });

  for (const width of [375, 1280]) {
    it(`keeps the search focused and in place through slow and empty results at ${width}px`, () => {
      cy.viewport(width, width === 375 ? 800 : 1200);
      cy.visit('/en/dreps/list?s=directory-acceptance-fixture');
      frame()
        .find('[data-directory-slot="governance-figures"] [aria-busy]')
        .should('have.attr', 'aria-busy', 'false');
      cy.document().then((doc) => doc.fonts.ready);
      const input = () => frame().find('input[type="search"]');
      const results = () =>
        frame().find('[data-directory-slot="directory-results"]');
      let scroll: number;
      let top: number;
      results().find('.dreps-table-wrapper').should('be.visible');
      input()
        .should('be.visible')
        .then(($input) => {
          const box = $input[0].getBoundingClientRect();
          cy.window().then((win) =>
            win.scrollTo(0, win.scrollY + box.top - 140),
          );
        });
      results()
        .should(($results) => {
          expect($results[0].getBoundingClientRect().top).to.be.within(
            150,
            750,
          );
        })
        .then(($results) => {
          scroll = $results[0].ownerDocument.defaultView!.scrollY;
          expect(scroll).to.be.greaterThan(0);
          top = $results[0].getBoundingClientRect().top;
        });

      input().type('{selectAll}directory-state-slow', {
        scrollBehavior: false,
      });
      frame()
        .find('[role="progressbar"][aria-label="Loading DReps…"]')
        .should('be.visible');
      results().find('.dreps-table-wrapper').should('be.visible');
      input().type('{selectAll}directory-state-empty{enter}', {
        scrollBehavior: false,
      });
      results().contains('No DReps match').should('be.visible');
      input().should('have.value', 'directory-state-empty').and('have.focus');
      results().should(($results) => {
        expect($results[0].getBoundingClientRect().top).to.be.closeTo(top, 1);
        expect($results[0].ownerDocument.defaultView!.scrollY).to.be.closeTo(
          scroll,
          1,
        );
      });

      frame()
        .find('button[aria-label="Clear search"]')
        .click({ scrollBehavior: false });
      cy.location('search').should('eq', '?page=1');
      results()
        .find('a[data-drep-link]')
        .filter(':visible')
        .should('contain.text', 'Ada Lovelace');
      input().should('have.value', '').and('have.focus');
      results().should(($results) => {
        expect($results[0].getBoundingClientRect().top).to.be.closeTo(top, 1);
      });
    });
  }

  it('applies the sheet only from its main button at 375 px', () => {
    cy.viewport(375, 800);
    cy.visit('/en/dreps/list?on_chain=active');
    frame().find('[data-directory-filters="row"]').should('not.be.visible');
    frame().contains('button', 'Filters · 1').click();
    cy.get('[role="dialog"]').should('be.visible');
    cy.get('[role="dialog"]').contains('label', 'Inactive').click();
    cy.get('[role="dialog"]')
      .contains('label', 'Include retired DReps')
      .click();
    cy.location('search').should('eq', '?on_chain=active');
    cy.get('[role="dialog"]').contains('button', 'Show 1 DRep').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.location('search').should(
      'eq',
      '?on_chain=inactive&include_retired=true&page=1',
    );
    frame().contains('button', 'Filters · 2').should('be.visible');
    frame().contains('button', 'Status: Inactive').should('be.visible');
    cy.document().then((doc) => {
      expect(doc.documentElement.scrollWidth).to.be.at.most(376);
    });

    frame().contains('button', 'Filters · 2').click();
    cy.get('[role="dialog"]').contains('label', 'Claimed').click();
    cy.focused().type('{esc}');
    cy.get('[role="dialog"]').should('not.exist');
    cy.focused().should('contain.text', 'Filters · 2');
    cy.location('search').should(
      'eq',
      '?on_chain=inactive&include_retired=true&page=1',
    );

    frame().contains('button', 'Include retired DReps').click();
    cy.location('search').should('eq', '?on_chain=inactive&page=1');
    frame().contains('button', 'Filters · 1').should('be.visible');
    cy.screenshot('directory-toolbar-375-filters-applied');
  });
});
