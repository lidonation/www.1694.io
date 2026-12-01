const id = () => Cypress.expose('votesId') as string;
for (const width of [375, 1280]) {
  it(`English Votes at ${width}px`, () => {
    cy.viewport(width, 1000);
    cy.weblateVisit(`/en/dreps/${id()}/votes`);
    cy.get('[data-votes-hydrated=true]').should('exist');
    cy.weblate('votes-ready');
    cy.weblateVisit(`/en/dreps/${id()}/votes?vote=did_not_vote`);
    cy.get('[data-votes-hydrated=true]').should('exist');
    cy.weblate('votes-not-voted');
  });
}

export {};
