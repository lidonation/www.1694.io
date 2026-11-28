import { headingViolations } from '../support/headingHierarchy';

const entries = () =>
  cy.get('main [data-testid^="drep-id-"]').filter(':visible');
const observations: object[] = [];
for (const theme of ['light', 'dark']) {
  for (const width of [320, 375, 390, 768, 1024, 1280]) {
    it(`public Preview: 24 real rows at ${width}px ${theme}`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/dreps/list', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      entries().should('have.length', 24);
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth,
        );
        expect(headingViolations(doc)).to.deep.equal([]);
      });
      entries()
        .find('[role="img"]')
        .filter(':visible')
        .each(($value) => {
          expect(
            $value[0].scrollWidth,
            $value.attr('aria-label'),
          ).to.be.at.most($value[0].clientWidth + 1);
        });
      entries().then(($entries) => {
        observations.push({
          width,
          theme,
          rows: $entries.length,
          nameSample: $entries.first().text().slice(0, 150),
        });
      });
      if (width === 390)
        cy.screenshot(`preview-390-${theme}`, { capture: 'fullPage' });
    });
  }
}
it('records a real page change without an intercept replacing the response', () => {
  cy.viewport(1280, 900);
  cy.visit('/en/dreps/list');
  entries().should('have.length', 24);
  let started = 0;
  cy.then(() => {
    started = Date.now();
  });
  cy.get('main nav[aria-label="Pagination"]')
    .contains('button', 'Next')
    .click();
  cy.location('search').should('contain', 'page=2');
  cy.get('#directory-result-count').should('have.focus');
  entries()
    .should('have.length', 24)
    .then(() =>
      observations.push({
        pageChangeObservedMs: Date.now() - started,
        includesCypressCommandOverhead: true,
      }),
    );
});
for (const option of ['drep_always_abstain', 'drep_always_no_confidence']) {
  it(`public Preview renders ${option} as an automatic option`, () => {
    cy.visit(`/en/dreps/list?s=${option}`);
    entries()
      .filter(`[data-testid*="${option}"]`)
      .should('contain.text', 'Automatic option')
      .find('button')
      .should('not.exist');
  });
}
after(() =>
  cy.writeFile(
    `${Cypress.expose('evidenceDir')}/browser-observations.json`,
    observations,
  ),
);
export {};
