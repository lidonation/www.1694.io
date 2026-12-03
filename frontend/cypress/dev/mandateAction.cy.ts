export {};
import type { AxeResults } from 'axe-core';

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
for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark'])
    it(`mandate forms at ${width}px ${theme}: hierarchy, reflow, semantics and contrast`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
      cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
      cy.visit('/en/dev/mandate-action');
      cy.readFile('node_modules/axe-core/axe.min.js').then((source) =>
        cy.window().then((win) => {
          const script = win.document.createElement('script');
          script.textContent = source;
          win.document.head.append(script);
        }),
      );
      cy.get(`[data-mandate-theme="${theme}"]`).then(
        { timeout: 60000 },
        async ($theme) => {
          const root = $theme[0];
          expect(root.scrollWidth).to.be.at.most(root.clientWidth + 1);
          expect(
            root.querySelector('[data-mandate-case="absent"] article'),
          ).to.equal(null);
          root.querySelectorAll('.governance-reference').forEach((card) => {
            expect(card.querySelectorAll('h2')).to.have.length(1);
            expect(card.querySelectorAll('h3,h4')).to.have.length(0);
            expect(card.scrollWidth).to.be.at.most(card.clientWidth + 1);
            card.querySelectorAll('p,h2,dt,dd,li > span').forEach((node) => {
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
          });
          expect(
            root.querySelector(
              '[data-mandate-case="treasury"] [data-form="full"]',
            )?.textContent,
          ).to.contain('Stake pools do not vote');
          expect(
            root.querySelectorAll(
              '[data-mandate-case="treasury"] [data-form="full"] [data-tally-bar]',
            ),
          ).to.have.length(2);
          expect(
            root.querySelectorAll('[data-form="compact"] [data-tally-bar]'),
          ).to.have.length(0);
          const win = root.ownerDocument.defaultView!;
          for (const card of root.querySelectorAll('.governance-reference')) {
            const result = await (
              win as unknown as {
                axe: {
                  run: (
                    element: Element,
                    options: unknown,
                  ) => Promise<AxeResults>;
                };
              }
            ).axe.run(card, {});
            expect(
              result.violations.map((v) => ({
                id: v.id,
                targets: v.nodes.map((n) => n.target),
              })),
            ).to.deep.equal([]);
          }
        },
      );
      cy.get(
        `[data-mandate-theme="${theme}"] [data-mandate-case="voting"] [data-form="compact"] a`,
      )
        .first()
        .should('contain', 'Vote on GovTool')
        .and('have.attr', 'target', '_blank');
      cy.get(
        `[data-mandate-theme="${theme}"] [data-mandate-case="info"] [data-form="full"]`,
      ).scrollIntoView();
      cy.screenshot(`mandate-${width}-${theme}`, { capture: 'viewport' });
    });
}

it('source-identified proposal renders full mandate in its side column', () => {
  cy.viewport(1280, 1000);
  cy.intercept('GET', '**/misc/epochs/first', { no: 1 });
  cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 600 });
  cy.fixture('mandate-action.json').then((mandate) => {
    const value = { availability: 'measured', value: 100, unit: 'ADA' };
    cy.intercept('GET', '**/actions-proposals/records/**', {
      record: {
        title: 'Source proposal',
        group: { slug: 'intersect', name: 'Intersect' },
        cycle: { slug: '2025', label: '2025' },
        requested: value,
        awarded: value,
        paid: value,
        mandateAction: mandate,
      },
    });
  });
  cy.visit(`/en/cardano-governance-proposals/${'a'.repeat(64)}%230`);
  cy.get('aside .governance-reference').should(
    'contain',
    'The on-chain mandate title',
  );
  cy.get('aside [data-tally-bar]').should('have.length', 3);
});
