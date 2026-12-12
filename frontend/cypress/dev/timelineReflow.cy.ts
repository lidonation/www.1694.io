export {};
const activeFeed = '[data-timeline-hydrated="true"]:visible';
const feed = () => cy.get(activeFeed).should('have.length', 1);
const profile = () =>
  `/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w/timeline`;
describe('Timeline reflow', () => {
  before(() =>
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Emulation.setEmulatedMedia',
        params: {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        },
      }),
    ),
  );
  after(() =>
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Emulation.setEmulatedMedia',
        params: { features: [] },
      }),
    ),
  );
  for (const width of [1536, 1280, 768, 375, 320])
    for (const theme of ['light', 'dark'])
      it(`reflows and preserves sticky/target geometry at ${width}px ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(profile());
        feed().should('exist');
        feed().contains('button', 'Pause loading').click();
        cy.document().then((doc) =>
          doc.documentElement.setAttribute('data-theme', theme),
        );
        feed().find('[data-timeline-epoch="594"] h3').scrollIntoView();
        cy.window().then((win) =>
          win.scrollBy({ top: 250, behavior: 'instant' }),
        );
        feed()
          .find('[data-epoch-header]')
          .first()
          .then((node) =>
            expect(node[0].getBoundingClientRect().top).to.be.at.least(-1),
          );
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
        );
        cy.window().then((win) =>
          expect(
            win.matchMedia('(prefers-reduced-motion: reduce)').matches,
          ).to.eq(true),
        );
        feed().then((node) =>
          expect(node[0].getAnimations({ subtree: true })).to.have.length(0),
        );
        feed()
          .find('[data-entry-id]')
          .first()
          .find('article a')
          .then((links) => {
            const rects = [...links].map((link) =>
              link.getBoundingClientRect(),
            );
            for (const rect of rects) expect(rect.height).to.be.at.least(44);
            for (let i = 0; i < rects.length; i++)
              for (let j = i + 1; j < rects.length; j++) {
                const a = rects[i],
                  b = rects[j];
                const overlap =
                  Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
                  Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
                expect(overlap).to.eq(false);
              }
          });
        cy.screenshot(`timeline-${width}-${theme}`, { capture: 'viewport' });
      });
});
