const votePath = () => `/en/dreps/${Cypress.expose('votesId')}/votes`;

for (const [width, sameLine] of [
  [1280, true],
  [320, false],
] as const) {
  it(`places the DRep votes notices at the end of the breadcrumb row at ${width}px`, () => {
    cy.viewport(width, 900);
    cy.visit(votePath());
    cy.get('[data-breadcrumb-row]').should(($row) => {
      const row = $row[0];
      const trail = row.querySelector('nav')!;
      const notices = row.querySelector('[data-breadcrumb-notices]')!;
      const trailBox = trail.getBoundingClientRect();
      const noticeBox = notices.getBoundingClientRect();
      expect(notices.textContent).to.contain('Source: Cardano preview');
      expect(notices.textContent).to.contain('Preview');
      expect(noticeBox.right).to.be.closeTo(
        row.getBoundingClientRect().right,
        1,
      );
      if (sameLine) {
        expect(trailBox.right).to.be.at.most(noticeBox.left);
        expect(trailBox.top).to.be.lessThan(noticeBox.bottom);
        expect(noticeBox.top).to.be.lessThan(trailBox.bottom);
      } else {
        expect(noticeBox.top).to.be.at.least(trailBox.bottom);
        expect(noticeBox.left).to.be.at.least(row.getBoundingClientRect().left);
      }
    });
    cy.get('[data-votes-heading]').should('be.visible');
  });
}
