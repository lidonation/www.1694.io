const directoryPath = '/en/cardano-mbos-groups';
const cards = '[data-mbo-grid] > li';
const kind = () => cy.get('main [role="combobox"]').filter(':contains("Kind")');
const role = () =>
  cy.get('main [role="combobox"]').filter(':contains("Funding role")');

describe('MBOs & Groups directory (#529)', () => {
  beforeEach(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
      enabled: true,
    });
  });
  afterEach(() => {
    cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
      enabled: false,
    });
  });
  it('filters to MBOs, opens PRAGMA and restores the filtered list with Back', () => {
    cy.visit(directoryPath);
    cy.get(cards).should('have.length', 6);
    kind().click();
    cy.contains('[role="option"]', 'Member-based organisations').click();
    cy.location('search').should('eq', '?kind=mbo');
    kind().should('be.focused');
    cy.get(cards).should('have.length', 2);
    cy.contains('main h3 a', 'PRAGMA').click();
    cy.get('main h1').should('have.text', 'PRAGMA');
    cy.go('back');
    cy.location('search').should('eq', '?kind=mbo');
    cy.get(cards).should('have.length', 2);
    cy.contains('main article', 'PRAGMA').within(() => {
      cy.contains('Not applicable').should('be.visible');
      cy.get('figure').should('not.exist');
      cy.get('[data-logo-placeholder]').should('exist');
    });
  });

  it('combines search, kind and role; Clear and Reset retain focus and the correct filters', () => {
    cy.visit(directoryPath);
    kind().click();
    cy.contains('[role="option"]', 'Member-based organisations').click();
    role().click();
    cy.contains('[role="option"]', /^Administrator$/).click();
    role().should('be.focused');
    cy.get('main input[type="search"]').type('INTERSECT');
    cy.location('search').should(
      'eq',
      '?q=INTERSECT&kind=mbo&role=administrator',
    );
    cy.get(cards).should('have.length', 1);
    cy.get('main [role="status"]').should('contain.text', '1 entry');
    cy.get('main input[type="search"]').should('be.focused');
    cy.contains('Active filters:')
      .should('contain.text', 'Kind: Member-based organisations')
      .and('contain.text', 'Funding role: Administrator');
    cy.get('main button[aria-label="Clear search"]').click();
    cy.location('search').should('eq', '?kind=mbo&role=administrator');
    cy.get('main input[type="search"]').should('be.focused');
    cy.contains('main button', 'Reset filters').click().should('be.focused');
    cy.location('search').should('eq', '');
    cy.get(cards).should('have.length', 6);
  });

  it('keeps one column below 768 and exactly two at tablet and 1536, with equal row heights', () => {
    cy.visit(directoryPath);
    for (const [width, columns] of [
      [375, 1],
      [767, 1],
      [768, 2],
      [1536, 2],
    ]) {
      cy.viewport(width, 1000);
      cy.get('[data-mbo-grid]').should(($grid) => {
        expect(
          getComputedStyle($grid[0]).gridTemplateColumns.split(' '),
        ).to.have.length(columns);
      });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      if (columns === 2)
        cy.get(cards).then(($cards) => {
          const first = $cards[0].getBoundingClientRect();
          const second = $cards[1].getBoundingClientRect();
          expect(first.top).to.eq(second.top);
          expect(first.height).to.eq(second.height);
        });
    }
    cy.screenshot('groups-1536-light', { capture: 'fullPage' });
  });

  it('wraps long German content and badges at 375 without clipping in both themes', () => {
    cy.viewport(375, 812);
    cy.visit('/de/cardano-mbos-groups?q=Gemeinschaft');
    cy.get(cards).should('have.length', 1);
    cy.get('main h3').should(
      'contain.text',
      'Gemeinschaft zur Weiterentwicklung',
    );
    for (const theme of ['light', 'dark']) {
      cy.document().then((doc) =>
        doc.documentElement.setAttribute('data-theme', theme),
      );
      cy.get(cards)
        .find('h3, p, [data-slot="badge"]')
        .each(($element) => {
          expect($element[0].scrollWidth).to.be.at.most(
            $element[0].clientWidth + 1,
          );
          expect(getComputedStyle($element[0]).textOverflow).not.to.eq(
            'ellipsis',
          );
        });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        ),
      );
      cy.screenshot(`groups-375-german-${theme}`, { capture: 'fullPage' });
    }
  });
});
