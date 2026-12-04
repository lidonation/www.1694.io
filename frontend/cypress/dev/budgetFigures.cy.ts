export {};

function luminance(color: string) {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? [])
    .slice(0, 3)
    .map(Number)
    .map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

for (const width of [320, 375, 768, 1023, 1024, 1280, 1536]) {
  it(`source figures reflow at ${width}px in both themes`, () => {
    cy.viewport(width, 1200);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
    cy.visit('/en/dev/budget-figures');
    cy.get('[data-figure-theme]').each(($theme) => {
      const theme = $theme[0];
      const cards = [...theme.querySelectorAll('[data-figure-card]')].map(
        (card) => card.getBoundingClientRect(),
      );
      if (width < 1024) expect(cards[1].top).to.be.greaterThan(cards[0].bottom);
      else expect(cards[1].top).to.equal(cards[0].top);
      theme.querySelectorAll('figure, time, strong').forEach((node) => {
        const rect = node.getBoundingClientRect();
        expect(rect.right, node.textContent!).to.be.at.most(
          (node.closest('[data-figure-card]') ?? theme).getBoundingClientRect()
            .right + 1,
        );
        expect(rect.width, node.textContent!).to.be.greaterThan(0);
      });
      theme
        .querySelectorAll('figcaption, strong, a, figure > span')
        .forEach((node) => {
          let parent: Element | null = node;
          while (
            parent &&
            getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)'
          )
            parent = parent.parentElement;
          const fg = luminance(getComputedStyle(node).color);
          const bg = luminance(getComputedStyle(parent!).backgroundColor);
          expect(
            (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
            node.textContent!,
          ).to.be.at.least(4.5);
        });
      theme.querySelectorAll('time').forEach((date) => {
        expect(getComputedStyle(date).whiteSpace).to.equal('nowrap');
        expect(date.textContent).to.contain('\u00a0');
      });
      const wallet = theme.querySelector<HTMLAnchorElement>(
        'a[href$="/cardano-treasury-funded-entities"]',
      )!;
      expect(wallet.textContent).to.equal("Link the organisation's wallet");
      expect(wallet.getBoundingClientRect().height).to.be.at.least(44);
      expect(theme.textContent).to.contain('The two differ by ₳\u00a01.00.');
      expect(theme.textContent).to.contain('Not imported yet');
    });
  });
}
