const groupsPath = '/en/cardano-mbos-groups';
const groupsFixture = (enabled: boolean) =>
  cy.request('POST', `${Cypress.expose('backendUrl')}/__mbo-directory`, {
    enabled,
  });
const groupContent = () => cy.get('main [data-slot="main"]');
const groupSources = () => cy.get('main aside');

describe('MBOs & Groups group page (#531)', () => {
  beforeEach(() => groupsFixture(true));
  afterEach(() => groupsFixture(false));

  it('search "Amaru", open it, follow PRAGMA, and Back twice returns to the search', () => {
    cy.visit(groupsPath);
    cy.get('main input[type="search"]').type('Amaru');
    cy.location('search').should('eq', '?q=Amaru');
    cy.contains('main h3 a', 'Amaru').click();
    cy.location('pathname').should('eq', `${groupsPath}/amaru`);
    cy.get('main h1').should('have.text', 'Amaru').and('be.focused');
    groupContent().contains('a', 'A project of: PRAGMA').click();
    cy.location('pathname').should('eq', `${groupsPath}/pragma`);
    cy.get('main h1').should('have.text', 'PRAGMA').and('be.focused');
    groupContent().contains('a', 'Related project: Amaru').should('be.visible');
    cy.go('back');
    cy.get('main h1').should('have.text', 'Amaru');
    cy.go('back');
    cy.location('pathname').should('eq', groupsPath);
    cy.location('search').should('eq', '?q=Amaru');
    cy.get('main input[type="search"]').should('have.value', 'Amaru');
  });

  it('"All MBOs & Groups" opens the unfiltered directory; Back still restores the filtered one', () => {
    cy.visit(`${groupsPath}?kind=mbo`);
    cy.contains('main h3 a', 'Intersect').click();
    cy.get('main h1').should('have.text', 'Intersect');
    groupContent().contains('a', 'All MBOs & Groups').click();
    cy.location('pathname').should('eq', groupsPath);
    cy.location('search').should('eq', '');
    cy.go('back');
    cy.get('main h1').should('have.text', 'Intersect');
    cy.go('back');
    cy.location('search').should('eq', '?kind=mbo');
  });

  it('external links carry ↗ and say they leave 1694.io', () => {
    cy.visit(`${groupsPath}/intersect`);
    groupContent()
      .contains('a', 'Official website')
      .should('have.attr', 'href', 'https://intersectmbo.org/')
      .and('have.attr', 'target', '_blank')
      .and('have.attr', 'rel', 'noopener noreferrer')
      .and(
        'have.attr',
        'aria-label',
        'Official website on intersectmbo.org, opens in a new tab',
      )
      .find('svg')
      .should('exist');
    groupSources()
      .find('a[target="_blank"]')
      .should('have.length.at.least', 2)
      .each(($link) => {
        expect($link.attr('aria-label')).to.match(/opens in a new tab$/);
        expect($link.find('svg')).to.have.length(1);
      });
  });

  for (const [width, beside] of [
    [375, false],
    [768, false],
    [1023, false],
    [1024, true],
    [1536, true],
  ] as const) {
    it(`at ${width}px the sources ${beside ? 'share the grid' : 'follow the content'} in DOM and visual order`, () => {
      cy.viewport(width, 900);
      cy.visit(`${groupsPath}/amaru`);
      cy.get('main h1').should('have.text', 'Amaru');
      groupContent().then(($main) =>
        groupSources().then(($aside) => {
          // DOM order is fixed: content, then sources.
          expect(
            $main[0].compareDocumentPosition($aside[0]) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).to.be.greaterThan(0);
          const content = $main[0].getBoundingClientRect();
          const sources = $aside[0].getBoundingClientRect();
          if (beside) {
            expect(sources.left).to.be.at.least(content.right);
            expect(sources.top).to.be.closeTo(content.top, 1);
            // About two thirds and one third.
            expect(
              content.width / (content.width + sources.width),
            ).to.be.within(0.6, 0.72);
          } else {
            expect(sources.top).to.be.at.least(content.bottom);
          }
        }),
      );
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        ),
      );
    });
  }

  it('an unknown group is the site not-found page, never another group', () => {
    cy.request({ url: `${groupsPath}/txpipe`, failOnStatusCode: false })
      .its('status')
      .should('eq', 404);
  });
});
