const base = '/cardano-mbos-groups';
describe('MBO route foundation (#528)', () => {
  it('serves directory and group titles; GET and HEAD unknown slugs are real site 404s', () => {
    for (const locale of ['en', 'de']) {
      cy.visit(`/${locale}${base}`);
      cy.title().should('eq', 'MBOs & Groups · 1694.io');
      cy.visit(`/${locale}${base}/pragma`);
      cy.title().should('eq', 'PRAGMA · MBOs & Groups · 1694.io');
      for (const method of ['GET', 'HEAD'])
        cy.request({
          method,
          url: `/${locale}${base}/missing`,
          failOnStatusCode: false,
        })
          .its('status')
          .should('eq', 404);
      cy.visit(`/${locale}${base}/missing`, { failOnStatusCode: false });
      cy.get('[data-system-page="not-found"]').should('be.visible');
    }
  });
  it('search replaces history, kind/role push, Back and reload restore address state', () => {
    cy.visit(`/en${base}?kind=mbo`);
    cy.get('main input').type('PRAGMA');
    cy.location('search').should('eq', '?q=PRAGMA&kind=mbo');
    cy.contains('[role="combobox"]', 'All roles').click();
    cy.contains('[role="option"]', 'Administrator').click();
    cy.location('search').should('eq', '?q=PRAGMA&kind=mbo&role=administrator');
    cy.go('back');
    cy.location('search').should('eq', '?q=PRAGMA&kind=mbo');
    cy.reload();
    cy.get('main input').should('have.value', 'PRAGMA');
    cy.contains('main a', 'PRAGMA').should(
      'have.attr',
      'href',
      `/en${base}/pragma`,
    );
  });
  it('unknown kind is replaced and reported; language change preserves the query', () => {
    cy.visit(`/en${base}?q=PRAGMA&kind=bad&role=recipient`);
    cy.location('search').should('eq', '?q=PRAGMA&role=recipient');
    cy.contains('We could not recognise that kind; showing all kinds.').should(
      'be.visible',
    );
    cy.get('header button[aria-label="Language: English"]').click();
    cy.contains('[role="menuitemradio"]', 'Deutsch').click();
    cy.location('pathname').should('eq', `/de${base}`);
    cy.location('search').should('eq', '?q=PRAGMA&role=recipient');
  });
  it('opens exactly one cycle and keeps it across reload', () => {
    cy.visit(`/en${base}/intersect?cycle=cardano-budget-2026`);
    cy.get('main h2').should('contain.text', 'Cardano Budget 2026');
    cy.reload();
    cy.get('main h2').should('contain.text', 'Cardano Budget 2026');
    cy.get('header a[aria-current="page"]').should('not.exist');
    cy.viewport(375, 812);
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(
        doc.documentElement.clientWidth,
      ),
    );
  });
});
