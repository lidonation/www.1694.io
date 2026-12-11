export function textFits() {
  cy.document().then((doc) => doc.fonts.ready);
  cy.get('[role="dialog"]').should(($dialog) => {
    const dialog = $dialog[0];
    const bounds = dialog.getBoundingClientRect();
    expect(dialog.scrollWidth, 'dialog horizontal overflow').to.be.at.most(
      dialog.clientWidth + 1,
    );
    for (const node of dialog.querySelectorAll<HTMLElement>(
      'button, input, label, p, h2, h3, [role="tab"]',
    )) {
      // Screen-reader announcements deliberately use clipped one-pixel boxes.
      if (!node.getClientRects().length || node.closest('.sr-only')) continue;
      const rect = node.getBoundingClientRect();
      expect(rect.left, node.textContent ?? node.tagName).to.be.at.least(
        bounds.left - 1,
      );
      expect(rect.right, node.textContent ?? node.tagName).to.be.at.most(
        bounds.right + 1,
      );
      expect(node.scrollWidth, node.textContent ?? node.tagName).to.be.at.most(
        node.clientWidth + 1,
      );
    }
  });
}
