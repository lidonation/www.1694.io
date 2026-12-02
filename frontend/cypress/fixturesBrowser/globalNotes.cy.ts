import 'cypress-axe';
const root = '[data-global-notes]';
function fixture(mode: string) {
  cy.request(`${Cypress.expose('globalNotesApi')}/__fixture?mode=${mode}`);
}
describe('Global Notes first-page presentation', () => {
  beforeEach(() => {
    fixture('public');
    cy.intercept('GET', '**/notes/all?page=1').as('firstPage');
  });
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`keeps shared cards, row-major order and long identities in bounds at ${width}px ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit('/en/dreps/notes', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get(`${root} article`).should('have.length', 10);
        cy.get(`${root} h1`).should('have.length', 1).and('have.text', 'Notes');
        cy.contains(root, 'Showing 10 of 20').should('be.visible');
        cy.get(`${root} nav`).should(
          width < 768 ? 'not.be.visible' : 'be.visible',
        );
        cy.get(`${root} article`).then(($cards) => {
          const first = $cards[0].getBoundingClientRect();
          const second = $cards[1].getBoundingClientRect();
          let expectedWidth =
            $cards[0].ownerDocument.documentElement.clientWidth -
            (width === 375 ? 32 : 64);
          if (width === 1280) expectedWidth = 852;
          if (width === 1536) expectedWidth = 534;
          expect(first.width).to.be.closeTo(expectedWidth, 2);
          if (width === 1536) {
            expect(first.top).to.equal(second.top);
            expect(first.height).to.equal(second.height);
            expect(first.left).to.be.lessThan(second.left);
          } else expect(second.top).to.be.greaterThan(first.top);
          expect($cards[0].id).to.equal('note-card-30');
          expect($cards[1].id).to.equal('note-card-29');
          for (const element of $cards.toArray())
            expect(element.scrollWidth).to.be.at.most(element.clientWidth);
        });
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
          for (const element of doc.querySelectorAll(
            `${root}, ${root} ol, ${root} article`,
          ))
            expect(getComputedStyle(element).overflowY).not.to.be.oneOf([
              'auto',
              'scroll',
            ]);
        });
        cy.get(`${root} article`).first().find('a').should('have.length', 3);
        cy.get(root)
          .should('not.contain.text', 'About notes')
          .and('not.contain.text', 'Notes in numbers')
          .and('not.contain.text', 'Use as vote rationale');
        cy.get(`${root} a[href*="workflow/notes/new"]`).should('not.exist');
        cy.get(root).screenshot(`global-notes-${width}-${theme}`, {
          scale: true,
        });
        cy.injectAxe();
        cy.checkA11y(root, { includedImpacts: ['critical', 'serious'] });
      });
    }
  }
  it('has a retryable failure, exact empty copy and no invented loading count', () => {
    fixture('error');
    cy.visit('/en/dreps/notes');
    cy.contains(root, 'We could not load the notes').should('be.visible');
    cy.get(root).should('not.contain.text', 'Showing');
    fixture('empty');
    cy.contains(`${root} button`, 'Try again').click();
    cy.contains(root, 'No notes yet').should('be.visible');
    cy.contains(
      root,
      'There are no notes you can read yet. Come back later.',
    ).should('be.visible');
  });
  it('uses localized labels without changing author content, and opens sign-in in place', () => {
    cy.viewport(375, 900);
    cy.visit('/de/dreps/notes');
    cy.wait('@firstPage');
    cy.get(`${root} h1`).should('have.text', 'Notizen');
    cy.get(`${root} article a`)
      .first()
      .should('have.attr', 'href')
      .and('match', /^\/de\/dreps\/.+\/notes$/);
    cy.contains(root, 'Ada Lovelace').should('be.visible');
    cy.visit('/en/dreps/notes');
    cy.wait('@firstPage');
    cy.contains(`${root} button`, 'Sign in').click();
    cy.get('dialog[open], [role="dialog"]').should('be.visible');
    cy.location('pathname').should('eq', '/en/dreps/notes');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('dialog[open], [role="dialog"]').should('not.exist');
    cy.contains(`${root} button`, 'Sign in').should('have.focus');
  });
});
