export {};

const rgb = (value: string) =>
  (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
function luminance(value: string) {
  const channels = rgb(value).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

for (const width of [375, 1280]) {
  for (const theme of ['light', 'dark']) {
    describe(`feedback at ${width}px in ${theme}`, () => {
      beforeEach(() => {
        cy.viewport(width, 1000);
        cy.intercept('GET', '**/misc/epochs/first', { no: 1 }).as('firstEpoch');
        cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
          epoch: 400,
        });
        cy.visit('/en/dev/components');
        cy.wait('@firstEpoch', { timeout: 30000 });
      });
      it('has legible badge/alert colours, full borders and static labelled loading', () => {
        cy.get(
          `section[aria-labelledby="theme-${theme}"] [data-feedback-gallery]`,
        ).within(() => {
          cy.get('[data-mark]').each(($mark) => {
            const badge = $mark[0].parentElement!;
            const style = getComputedStyle(badge);
            expect(
              contrast(style.color, style.backgroundColor),
              badge.textContent!,
            ).to.be.at.least(4.5);
            const mark = $mark[0].getBoundingClientRect();
            expect(mark.width).to.equal(8);
            expect(mark.height).to.equal(8);
          });
          cy.get('[role="alert"], [role="status"]')
            .filter(
              (_, el) =>
                !el.querySelector('[data-skeleton]') && el.tagName === 'DIV',
            )
            .each(($alert) => {
              const style = getComputedStyle($alert[0]);
              expect(
                contrast(style.color, style.backgroundColor),
              ).to.be.at.least(4.5);
              for (const side of ['Top', 'Right', 'Bottom', 'Left'])
                expect(style[`border${side}Width`]).to.equal('1px');
            });
          cy.contains('Loading DReps…').should('be.visible');
          cy.get('[data-skeleton]').each(($block) =>
            expect(getComputedStyle($block[0]).animationName).to.equal('none'),
          );
        });
      });
      it('stays in the viewport and respects focus and dismissal', () => {
        const root = `section[aria-labelledby="theme-${theme}"] [data-feedback-gallery]`;
        const first = `${root} button[aria-label="About these amounts"]`;
        const second = `${root} button[aria-label="About these votes"]`;

        cy.get(first).scrollIntoView();

        cy.get(first).click();
        cy.get(first).should('have.attr', 'aria-expanded', 'true');
        cy.get('[data-slot="popover-content"]')
          .should('be.visible')
          .and('have.focus')
          .then(($panel) => {
            const rect = $panel[0].getBoundingClientRect();
            expect(rect.left).to.be.at.least(15);
            expect(rect.right).to.be.at.most(width - 15);
            if (width < 768)
              cy.get(`${root} [data-info-card]`).then(($card) =>
                expect(rect.width).to.be.closeTo(
                  $card[0].getBoundingClientRect().width,
                  1,
                ),
              );
            else expect(rect.width).to.be.at.most(320);
            cy.get(first).should(
              'have.attr',
              'aria-controls',
              $panel.attr('id'),
            );
            const style = getComputedStyle($panel[0]);
            expect(style.backgroundColor).to.equal(
              theme === 'dark' ? 'rgb(20, 27, 49)' : 'rgb(255, 255, 255)',
            );
          });
        cy.get('[data-slot="popover-content"]').type('{esc}');
        cy.get(first)
          .should('have.focus')
          .and('have.attr', 'aria-expanded', 'false');
        cy.get(first).click();
        cy.get('[data-slot="popover-content"]')
          .should('be.visible')
          .and('have.focus');
        cy.get(second).click();
        cy.get(first).should('have.attr', 'aria-expanded', 'false');
        cy.get('[data-slot="popover-content"]')
          .should('have.length', 1)
          .and('have.focus')
          .and('contain.text', 'Recorded votes');
        cy.get('[data-slot="popover-content"] button')
          .contains('Close')
          .click();
        cy.get(second).should('have.focus');
        cy.get(first).click();
        cy.get(`${root} button`).contains('Retry').click();
        cy.get(first).should('have.attr', 'aria-expanded', 'false');
        cy.get(`${root} button`).contains('Retry').should('have.focus');
        cy.get(first).click();
        cy.get(second).focus();
        cy.get(second).should('have.focus');
        cy.get('[data-slot="popover-content"]').should('not.exist');
      });
    });
  }
}
