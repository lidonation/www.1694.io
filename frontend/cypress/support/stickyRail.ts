// Measure the viewport rectangle twice. A computed "sticky" alone also passes
// when the item stretches, is trapped by overflow, or ends in a short grid row.
export function staysInView(selector: string) {
  cy.get(selector).then(([rail]) => {
    const win = rail.ownerDocument.defaultView!;
    const start = win.scrollY + rail.getBoundingClientRect().top;
    for (const distance of [40, 100]) {
      cy.scrollTo(0, start + distance);
      cy.get(selector).should(([el]) => {
        const box = el.getBoundingClientRect();
        expect(box.top).to.be.closeTo(24, 1);
        expect(box.bottom).to.be.at.most(win.innerHeight);
      });
    }
  });
}
