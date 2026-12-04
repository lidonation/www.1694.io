export {};
const fixture = () => Cypress.expose('pulseFixtureUrl') as string;
const control = (state: object) => cy.request('POST', fixture(), state);
const group = () => cy.get('[data-entry-id="delegation_group:2026-07-07"]');
describe('Pulse small delegations', () => {
  beforeEach(() => {
    control({ reset: true });
    control({ groupCount: 14 });
  });
  for (const width of [375, 1280])
    it(`opens in place, preserves open members on head updates and reflows at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/en/cardano-governance-pulse');
      cy.get('[data-pulse-hydrated=true]').should('exist');
      group().contains('Delegations · on chain').should('be.visible');
      group().contains('7 July, UTC day').should('be.visible');
      group().contains('to 9 DReps').should('be.visible');
      group().find('button').contains('Show all 14').click();
      group()
        .find('button')
        .contains('Show all 14')
        .should('have.attr', 'aria-expanded', 'true');
      group().find('ul li').should('have.length', 10);
      group()
        .contains('a', 'Alice')
        .should('have.attr', 'href', '/en/dreps/alice');
      group().contains('No name provided').should('exist');
      group().contains('button', 'Show more delegations').click();
      group().find('ul li').should('have.length', 14);
      group().find('ul li a').first().focus();
      group()
        .find('ul li')
        .first()
        .then((el) => {
          const top = el[0].getBoundingClientRect().top;
          control({ groupCount: 15 });
          group()
            .find('h4', { timeout: 20000 })
            .should('have.text', '15 small delegations');
          group()
            .find('ul li')
            .should('have.length', 14)
            .first()
            .then((after) =>
              expect(after[0].getBoundingClientRect().top).to.be.closeTo(
                top,
                1,
              ),
            );
          group().find('ul li a').first().should('be.focused');
        });
      cy.get('[data-entry-id]').should('have.length', 1);
      cy.contains('button', /new events ↑/).should('not.exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.screenshot(`pulse-delegations-${width}-open`, { capture: 'viewport' });
      group().contains('button', 'Show fewer').click();
      group().contains('button', 'Show all 15').should('be.focused');
      group().contains('button', 'Show all 15').click();
      group().find('ul li').should('have.length', 10);
      group().contains('button', 'Show more delegations').click();
      group().find('ul li').should('have.length', 15);
    });
  it('retains the DRep scope and retries a failed group load inside the entry', () => {
    control({ fail: 'group' });
    cy.viewport(375, 900);
    cy.visit('/en/cardano-governance-pulse?drep=drep1alice');
    cy.get('[data-pulse-hydrated=true]').should('exist');
    group().contains('to 1 DRep').should('be.visible');
    group().contains('button', 'Show all 5').click();
    group().contains('Could not load delegations.').should('be.visible');
    group().contains('button', 'Try again').click();
    group().find('ul li').should('have.length', 5);
    group()
      .find('ul li > a')
      .each((a) => expect(a.attr('href')).to.eq('/en/dreps/drep1alice'));
  });
});
