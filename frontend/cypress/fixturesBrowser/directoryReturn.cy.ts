const openedDRep = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const leftSearch = '?s=directory-layout-fixture&on_chain=active&page=2';
const listResults = () =>
  cy.get('main [data-directory-slot="directory-results"]');
const rowLink = () =>
  listResults().find(`a[data-drep-link="${openedDRep}"]`).filter(':visible');
const backLink = () => cy.get('main [data-profile-back]');
const listCrumb = () =>
  cy.contains('main nav[aria-label="Breadcrumb"] a', 'DReps');

// Search and filter, go to page 2, scroll to a row and open its profile.
// Yields the scroll position the list was left at.
function openProfileFromPageTwo() {
  cy.viewport(1280, 500);
  cy.visit('/en/dreps/list?s=directory-layout-fixture&on_chain=active');
  listResults().find('nav').contains('button', 'Next').click();
  listResults().find('nav').should('contain.text', 'Page 2 of 51');
  cy.get('#directory-result-count').should('have.focus');
  rowLink().should('have.length', 1).scrollIntoView();
  return cy
    .window()
    .its('scrollY')
    .should('be.greaterThan', 0)
    .then((left) => {
      rowLink().click({ scrollBehavior: false });
      cy.location('pathname').should('eq', `/en/dreps/${openedDRep}/timeline`);
      backLink().should('have.attr', 'href', `/en/dreps/list${leftSearch}`);
      listCrumb().should('have.attr', 'href', `/en/dreps/list${leftSearch}`);
      return cy.wrap(left);
    });
}

function expectReturnedTo(left: number) {
  cy.location('pathname').should('eq', '/en/dreps/list');
  cy.location('search').should('eq', leftSearch);
  listResults().find('nav').should('contain.text', 'Page 2 of 51');
  cy.focused()
    .should('have.attr', 'data-drep-link', openedDRep)
    .and('be.visible');
  cy.window().its('scrollY').should('be.closeTo', left, 2);
}

function expectCleanList(search: string) {
  cy.location('search').should('eq', search);
  rowLink().should('exist');
  cy.window().its('scrollY').should('eq', 0);
  cy.focused().should('not.exist');
}

describe('Into a profile and back (#298)', () => {
  it('the Back button returns to the same search, filter, page, scroll position and row', () => {
    openProfileFromPageTwo().then((left) => {
      cy.go('back');
      expectReturnedTo(left);

      // Forward and Back again lands on the same row.
      cy.go('forward');
      cy.location('pathname').should('eq', `/en/dreps/${openedDRep}/timeline`);
      cy.go('back');
      expectReturnedTo(left);
    });
    // The same address typed afresh starts at the top with nothing focused.
    cy.visit(`/en/dreps/list${leftSearch}`);
    expectCleanList(leftSearch);
  });

  it('Back to DReps and the profile breadcrumb return to the same place', () => {
    openProfileFromPageTwo().then((left) => {
      backLink().click();
      expectReturnedTo(left);
      rowLink().click({ scrollBehavior: false });
      listCrumb().click();
      expectReturnedTo(left);
    });
  });

  it('a profile opened directly links to the unfiltered list', () => {
    cy.viewport(1280, 500);
    cy.visit(`/en/dreps/${openedDRep}`);
    listCrumb().should('have.attr', 'href', '/en/dreps/list');
    backLink().should('have.attr', 'href', '/en/dreps/list').click();
    cy.location('pathname').should('eq', '/en/dreps/list');
    expectCleanList('');
  });
});
