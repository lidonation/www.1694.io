import summary from '../../../src/tests/fixtures/cycleSummary.preview-intersect.json';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';
import fixture from '../../fixtures/cycle-proposal-list.json';
const groups = catalogue.groups.map((g) => ({
  ...g,
  cycles: catalogue.cycles
    .filter((c) => c.groupSlug === g.slug)
    .map((c) => ({ ...c, hasRecords: true })),
  defaultCycle:
    catalogue.cycles.filter((c) => c.groupSlug === g.slug).at(-1)?.slug ?? null,
}));
describe('#377 toolbar public-route smoke', () => {
  beforeEach(() => {
    const backend = Cypress.expose('backendUrl');
    cy.intercept('GET', `${backend}/funding-groups`, groups);
    cy.intercept('GET', `${backend}/funding-groups/*/cycles/*`, {
      group: groups[0],
      cycle: catalogue.cycles[0],
    });
    cy.intercept('GET', `${backend}/actions-proposals/freshness*`, {
      final: true,
      stale: false,
    });
    cy.intercept(
      'GET',
      `${backend}/funding-groups/*/cycles/*/summary`,
      summary,
    );
    cy.intercept({ method: 'GET', pathname: '/actions-proposals' }, fixture);
  });
  for (const width of [375, 1536])
    it(`exposes public discovery controls outside the group card at ${width}px`, () => {
      cy.viewport(width, 950);
      cy.visit(
        '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
      );
      cy.get('[data-slot="proposal-toolbar"] input[type=search]')
        .filter(':visible')
        .should('have.length', 1)
        .type('Midgard');
      cy.location('search')
        .should('include', 'search=Midgard')
        .and('include', 'page=1');
      cy.get('[data-slot="group-card"]')
        .contains('[role="combobox"]', 'Group')
        .should('be.visible');
      cy.get('[data-slot="proposal-toolbar"]')
        .contains('[role="combobox"]', 'Group')
        .should('not.exist');
      cy.contains('button', 'Download CSV')
        .should('be.visible')
        .and('not.be.disabled');
      if (width < 1024) {
        cy.contains('button', 'Filters (0)').click();
        cy.get('[role=dialog] h2').should('have.text', 'Filters');
      } else {
        cy.get('[data-proposal-filters=rail]')
          .should('be.visible')
          .find('legend')
          .first()
          .should('have.text', 'On chain');
      }
    });
});
