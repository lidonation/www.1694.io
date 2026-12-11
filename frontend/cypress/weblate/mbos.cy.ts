import en from '../../messages/en.json';

// English MBOs & Groups contexts for Weblate reviewers (#536). Cycle figures
// stay unavailable here; the proposals capture shows them in full.
const base = '/en/cardano-mbos-groups';
const backend = () => Cypress.expose('backendUrl') as string;
const directory = (mode?: string) =>
  cy.request('POST', `${backend()}/__mbo-directory`, {
    enabled: true,
    ...(mode ? { mode } : {}),
  });

for (const width of [375, 1280]) {
  describe(`MBOs & Groups Weblate contexts at ${width}px`, () => {
    beforeEach(() => {
      cy.viewport(width, 1000);
      directory();
      cy.intercept('GET', `${backend()}/funding-groups/*/cycles/*`, {
        statusCode: 503,
        body: {},
      });
      cy.intercept('GET', `${backend()}/funding-groups/*/cycles/*/summary`, {
        statusCode: 503,
        body: {},
      });
    });
    afterEach(() =>
      cy.request('POST', `${backend()}/__mbo-directory`, { enabled: false }),
    );

    it('captures the directory, its filters and its recovery states', () => {
      cy.weblateVisit(base);
      cy.get('[data-mbo-grid] > li').should('have.length.at.least', 6);
      cy.weblate('mbos-directory');
      cy.weblateVisit(`${base}?kind=mbo&role=administrator`);
      cy.contains('main', en.mboDirectory.activeFilters.split(':')[0]).should(
        'be.visible',
      );
      cy.weblate('mbos-directory-filtered');
      cy.weblateVisit(`${base}?q=no-such-group`);
      cy.contains('main', en.mboRoutes.empty).should('be.visible');
      cy.weblate('mbos-directory-no-match');
      cy.weblateVisit(`${base}?kind=made-up`);
      cy.contains('main', en.mboRoutes.unknownKind).should('be.visible');
      cy.weblate('mbos-directory-unknown-kind');
      directory('error');
      cy.weblateVisit(base);
      cy.contains('main', en.mboRoutes.failed).should('be.visible');
      cy.weblate('mbos-directory-failed');
    });

    for (const slug of ['intersect', 'amaru', 'pragma']) {
      it(`captures the ${slug} group page`, () => {
        cy.weblateVisit(`${base}/${slug}`);
        cy.get('main h1').should('be.visible');
        cy.contains('main', en.mboDetail.sources).should('exist');
        cy.weblate(`mbos-group-${slug}`);
      });
    }

    it('captures a corrected cycle address', () => {
      cy.weblateVisit(`${base}/intersect?cycle=no-such-cycle`);
      cy.contains('main', en.mboProcess.title).should('be.visible');
      cy.weblate('mbos-group-cycle-corrected');
    });
  });
}

export {};
