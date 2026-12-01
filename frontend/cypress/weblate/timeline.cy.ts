const id = () => Cypress.expose('timelineId') as string;
for (const width of [375, 1280]) {
  it(`English Timeline at ${width}px`, () => {
    cy.viewport(width, 1000);
    cy.weblateVisit(`/en/dreps/${id()}/timeline`);
    cy.get('#timeline-epoch-594').should('exist');
    cy.weblate('timeline-ready');
    cy.contains('button', 'Reading this timeline').click();
    cy.weblate('timeline-explanation');
  });
}

export {};
