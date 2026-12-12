export {};
function luminance(color: string) {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? [])
    .slice(0, 3)
    .map(Number)
    .map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
for (const width of [320, 375, 768, 1023, 1024, 1280, 1536]) {
  it(`proposal forms reflow with independent links and legible text at ${width}px, both themes`, () => {
    cy.viewport(width, 1200);
    cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
    cy.visit('/en/dev/proposal-cards');
    cy.get('[data-card-theme]').each(($theme) => {
      const theme = $theme[0];
      expect(theme.scrollWidth).to.be.at.most(theme.clientWidth + 1);
      expect(theme.querySelectorAll('article')).to.have.length(7);
      expect(theme.querySelector('a a')).to.equal(null);
      theme.querySelectorAll('[data-proposal-card]').forEach((card) => {
        const rect = card.getBoundingClientRect();
        expect(rect.width).to.be.greaterThan(0);
        card
          .querySelectorAll('p,figure,dl,footer,h3')
          .forEach((node) =>
            expect(
              node.getBoundingClientRect().right,
              node.textContent!,
            ).to.be.at.most(rect.right + 1),
          );
        const destination = card.querySelector<HTMLAnchorElement>('footer a')!;
        expect(destination.getBoundingClientRect().height).to.be.at.least(44);
        expect(destination.href).not.to.contain('/en/en/');
        // The title's centre is covered by the native proposal-link overlay, not a click handler.
        const title = card.querySelector('h3')!;
        const titleRect = title.getBoundingClientRect();
        if (titleRect.top >= 0 && titleRect.top < window.innerHeight) {
          const hit = card.ownerDocument.elementFromPoint(
            titleRect.left + titleRect.width / 2,
            titleRect.top + Math.min(10, titleRect.height / 2),
          );
          expect(hit?.closest('a')?.getAttribute('href')).to.equal(
            destination.getAttribute('href'),
          );
        }
      });
      theme.querySelectorAll('p,dt,figcaption,h3,footer a').forEach((node) => {
        let bg: Element | null = node;
        while (
          bg &&
          getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)'
        )
          bg = bg.parentElement;
        const a = luminance(getComputedStyle(node).color),
          b = luminance(getComputedStyle(bg!).backgroundColor);
        expect(
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          node.textContent!,
        ).to.be.at.least(4.5);
      });
      const first = theme.querySelector('[data-proposal-card]')!;
      expect(first.textContent).to.contain('Yes 81.25%');
      expect(first.textContent).to.contain('No 12.5%');
      expect(theme.textContent).to.contain('Final shares pending');
      expect(theme.textContent).to.contain(
        'AlphaGrowth has published no awards.',
      );
    });
    cy.contains('button', 'adastat').click();
    // Shared configuration currently keeps internal action pages unavailable, so its GovTool fallback stands.
    cy.get('[data-testid="onchain-line"] a')
      .first()
      .should('have.attr', 'href')
      .and('contain', 'gov.tools');
  });
}

it('opens a chain-identified proposal through the source-only API, without a numeric poll request', () => {
  cy.viewport(1280, 1000);
  const id = 'a'.repeat(64) + '#0';
  const value = { availability: 'measured', value: 100, unit: 'ADA' };
  cy.intercept('GET', '**/actions-proposals/records/**', {
    record: {
      id,
      title: 'Source-backed proposal opened',
      group: { slug: 'intersect', name: 'Intersect' },
      cycle: { slug: 'sample', label: 'Sample cycle' },
      requested: value,
      awarded: value,
      paid: { availability: 'not published', reason: 'No payments published' },
    },
  }).as('sourceRecord');
  let numericPollRead = false;
  cy.intercept('GET', '**/actions-proposals/NaN/**', () => {
    numericPollRead = true;
  });
  cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
  cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
  cy.visit('/en/dev/proposal-cards');
  cy.get('[data-proposal-card]').first().find('footer a').click();
  cy.wait('@sourceRecord');
  cy.get('h1').should('contain', 'Source-backed proposal opened');
  cy.contains('Back to proposals').should(
    'have.attr',
    'href',
    '/en/cardano-governance-proposals?group=intersect&cycle=sample',
  );
  cy.then(() => expect(numericPollRead).to.equal(false));
});
