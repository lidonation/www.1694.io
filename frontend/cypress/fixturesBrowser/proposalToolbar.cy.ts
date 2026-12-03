import 'cypress-axe';
const path =
  '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget';
describe('#377 URL toolbar (isolated public source fixture)', () => {
  beforeEach(() => {
    const backend = Cypress.expose('backendUrl') as string;
    expect(new URL(backend).hostname).to.equal('127.0.0.1');
    expect(new URL(backend).port).to.equal('23770');
    // Explicitly permit only endpoints served by this harness's loopback fixture.
    for (const pathname of [
      '/actions-proposals',
      '/actions-proposals/**',
      '/funding-groups',
      '/funding-groups/**',
    ]) {
      cy.intercept(
        { method: 'GET', hostname: '127.0.0.1', port: 23770, pathname },
        (request) => request.continue(),
      );
    }
  });
  for (const width of [375, 768, 1024, 1280, 1536])
    it(`responsive filters, grid and targets at ${width}px in both themes`, () => {
      cy.viewport(width, 950);
      cy.visit(path);
      cy.get('[data-slot="group-card"] h2').should('have.text', 'Intersect');
      cy.contains('39 proposals with an on-chain record').should('be.visible');
      cy.get('[data-proposal-card]').should('have.length', 12);
      cy.contains('button', 'Download CSV').then(($e) =>
        expect($e[0].getBoundingClientRect().height).to.be.at.least(44),
      );
      cy.get('[data-proposal-filters="rail"]').should(
        width >= 1536 ? 'be.visible' : 'not.be.visible',
      );
      cy.get('[data-proposal-filters="row"]').should(
        width >= 1024 && width < 1536 ? 'be.visible' : 'not.be.visible',
      );
      cy.get('[data-proposal-filters="sheet"]').should(
        width < 1024 ? 'be.visible' : 'not.be.visible',
      );
      cy.get('[data-proposal-card]')
        .first()
        .parent()
        .parent()
        .then(($grid) =>
          expect(
            getComputedStyle($grid[0]).gridTemplateColumns.split(' ').length,
          ).to.equal(width < 768 ? 1 : width < 1280 ? 2 : 3),
        );
      cy.get('input[type="search"]')
        .filter(':visible')
        .then(($e) =>
          expect($e[0].getBoundingClientRect().height).to.be.at.least(44),
        );
      cy.get('input[type="search"]').filter(':visible').type('Core');
      cy.get('[data-slot="proposal-toolbar"] button:not([role=checkbox])')
        .filter(':visible')
        .each(($e) => {
          expect($e[0].getBoundingClientRect().height).to.be.at.least(44);
          expect($e[0].getBoundingClientRect().width).to.be.at.least(44);
        });
      cy.get('nav[aria-label="Proposal pages"] a')
        .filter(':visible')
        .each(($e) => {
          expect($e[0].getBoundingClientRect().height).to.be.at.least(44);
          expect($e[0].getBoundingClientRect().width).to.be.at.least(44);
        });
      for (const theme of ['light', 'dark']) {
        cy.get('html').invoke('attr', 'data-theme', theme);
        cy.injectAxe();
        cy.checkA11y('main');
        cy.get('body').then(($body) =>
          expect($body[0].scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`toolbar-${width}-${theme}`, { capture: 'viewport' });
      }
      if (width >= 1536) {
        cy.get('[data-proposal-filters="rail"]').then(($e) =>
          expect($e[0].getBoundingClientRect().width).to.equal(304),
        );
        cy.get('[data-proposal-filters="rail"] legend')
          .first()
          .should('have.text', 'On chain');
        cy.get('[data-proposal-filters="rail"] [data-slot="label"]')
          .first()
          .then(($e) =>
            expect($e[0].getBoundingClientRect().height).to.equal(36),
          );
      }
    });
  it('stages choices in the keyboard modal, traps focus, discards Escape and restores the trigger', () => {
    cy.viewport(375, 950);
    cy.visit(path);
    cy.get('[data-slot="group-card"] h2').should('have.text', 'Intersect');
    cy.get('[data-proposal-filters="sheet"] button')
      .filter(':visible')
      .should('have.length', 1)
      .focus()
      .should('be.focused');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.get('[role="dialog"]')
      .should('be.visible')
      .within(() => {
        cy.get('h2').should('have.text', 'Filters');
        cy.get('button:not([role=checkbox])').each(($e) =>
          expect($e[0].getBoundingClientRect().height).to.be.at.least(44),
        );
        cy.contains('button', 'Apply filters').then(($e) =>
          expect($e[0].getBoundingClientRect().height).to.be.at.least(44),
        );
        cy.contains('label', 'Core').click();
      });
    for (let i = 0; i < 8; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().closest('[role="dialog"]').should('exist');
    }
    cy.focused().type('{esc}');
    cy.get('[role="dialog"]').should('not.exist');
    cy.contains('button', 'Filters (0)').should('be.focused');
    cy.location('search').should('not.include', 'track=');
    cy.contains('button', 'Filters (0)').click();
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Core').click();
      cy.contains('button', 'Apply filters').click();
    });
    cy.location('search')
      .should('include', 'track=Core')
      .and('include', 'page=1');
    cy.contains('button', 'Filters (1)').should('be.focused');
  });
  it('search, record-defined filter, sort and page survive reload and Back', () => {
    cy.viewport(1280, 950);
    cy.visit(path);
    cy.get('[data-slot="group-card"] h2').should('have.text', 'Intersect');
    cy.get('input[type="search"]').filter(':visible').type('Core');
    cy.location('search')
      .should('include', 'search=Core')
      .and('include', 'page=1');
    cy.get('[data-proposal-filters="row"]').contains('button', 'Track').click();
    cy.get('[data-proposal-filters="row"] label')
      .filter(':visible')
      .contains('Core')
      .click();
    cy.location('search').should('include', 'track=Core');
    cy.get('input[type="search"]').filter(':visible').click();
    cy.contains('[role="combobox"]', 'Sort').click();
    cy.contains('[role="option"]', 'Budget · Ascending').click();
    cy.location('search')
      .should('include', 'sort=budget')
      .and('include', 'order=asc');
    cy.get('nav[aria-label="Proposal pages"]').contains('a', '2').click();
    cy.location('search').should('include', 'page=2');
    cy.get('[data-proposal-card] h3')
      .filter(':visible')
      .first()
      .should('have.text', 'Core proposal 13');
    cy.reload();
    cy.get('[data-proposal-card] h3')
      .filter(':visible')
      .first()
      .should('have.text', 'Core proposal 13');
    cy.go('back');
    cy.location('search')
      .should('include', 'page=1')
      .and('include', 'track=Core')
      .and('include', 'search=Core')
      .and('include', 'sort=budget');
    cy.get('[data-proposal-card] h3')
      .filter(':visible')
      .first()
      .should('have.text', 'Core proposal 1');
  });
  it('clamps a page beyond the last, and shows no phantom pager for no matches', () => {
    cy.visit(`${path}&page=999`);
    cy.location('search').should('include', 'page=4');
    cy.get('[data-proposal-card]').should('have.length', 3);
    cy.get('input[type="search"]').filter(':visible').type('unmatched');
    cy.contains('No proposals match').should('be.visible');
    cy.get('nav[aria-label="Proposal pages"]').should('not.exist');
  });
});
