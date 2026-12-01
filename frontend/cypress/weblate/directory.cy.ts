for (const width of [375, 1280]) {
  for (const [state, query] of [
    ['ready', '?s=directory-layout-fixture'],
    ['empty', '?s=directory-state-empty'],
    ['failed', '?s=directory-state-failed'],
  ]) {
    it(`English directory ${state} at ${width}px`, () => {
      cy.viewport(width, 1000);
      cy.weblateVisit(`/en/dreps/list${query}`);
      cy.get('[data-directory-frame]').last().should('be.visible');
      cy.weblate(`directory-${state}`);
    });
  }
}

export {};
