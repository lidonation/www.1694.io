import { setThemePreference } from '../support/accountFixtures';
for (const theme of ['light', 'dark']) {
  it(`keeps the full tally beside the title without allocating empty rows in ${theme}`, () => {
    cy.intercept('GET', '**/api/dreps/vote-rationale*', {
      body: { comment: 'Public accountability matters. '.repeat(20) },
    });
    cy.viewport(1536, 900);
    cy.visit('/en/dev/large-desktop', {
      onBeforeLoad: (win) => setThemePreference(win, theme),
    });
    cy.get('html').should('have.attr', 'data-theme', theme);
    cy.get('.reference-full-layout')
      .first()
      .contains('Read full rationale')
      .should('be.visible');
    cy.get('[data-reference-tally]').first().should('not.be.empty');
    cy.get('.reference-full-layout')
      .first()
      .should((el) => {
        const box = el[0].getBoundingClientRect();
        const links = el[0]
          .querySelector('[data-reference-links]')!
          .getBoundingClientRect();
        const tally = el[0]
          .querySelector('[data-reference-tally]')!
          .getBoundingClientRect();
        const title = el[0]
          .querySelector('.reference-title')!
          .getBoundingClientRect();
        expect(tally.top).to.be.closeTo(title.top, 1);
        expect(tally.left).to.be.greaterThan(title.right);
        expect(
          box.bottom - Math.max(links.bottom, tally.bottom),
        ).to.be.lessThan(2);
        expect(
          getComputedStyle(el[0]).gridTemplateRows.split(' '),
        ).to.have.length(4);
      });
    cy.screenshot(`large-desktop-final-${theme}`, { capture: 'fullPage' });
  });
}
