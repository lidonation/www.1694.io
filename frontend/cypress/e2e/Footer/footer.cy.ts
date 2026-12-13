export {};

const locales = ['en', 'de', 'sw', 'vi', 'ja', 'zh'];

function luminance(rgb: string) {
  const channels = rgb
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map(Number)
    .map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

describe('shared footer', () => {
  it('caps wide desktop content at 1440px with five 288px tracks', () => {
    cy.viewport(1600, 900);
    cy.visit('/en/dreps/list');
    cy.get('.footer-grid').should(($grid) => {
      expect($grid[0].getBoundingClientRect().width).to.equal(1440);
      expect(getComputedStyle($grid[0]).gridTemplateColumns).to.equal(
        '288px 288px 288px 288px 288px',
      );
    });
  });

  for (const locale of locales) {
    for (const width of [375, 768, 1280, 1536]) {
      for (const theme of ['light', 'dark']) {
        it(`${locale} at ${width}px in ${theme}`, () => {
          cy.viewport(width, 900);
          cy.visit(`/${locale}/dreps/list`, {
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get('footer')
            .should('have.length', 1)
            .and('have.attr', 'data-theme', 'dark');
          cy.get('.footer-grid').should(($grid) => {
            const grid = $grid[0];
            const styles = getComputedStyle(grid);
            const tracks = styles.gridTemplateColumns
              .split(' ')
              .map(parseFloat);
            // Brand, Explore across two tracks, and two link groups (56de9bb7).
            expect(tracks).to.have.length(width >= 768 ? 5 : 2);
            expect(Math.max(...tracks) - Math.min(...tracks)).to.be.lessThan(1);
            const brand = grid
              .querySelector('.footer-brand')!
              .getBoundingClientRect();
            const firstNav = grid.querySelector('nav')!.getBoundingClientRect();
            if (width < 768) expect(brand.bottom).to.be.lessThan(firstNav.top);
            if (width >= 768) expect(brand.top).to.equal(firstNav.top);
            if (width === 1536) {
              // Classic scrollbars reduce the available layout viewport.
              const available = grid.ownerDocument.documentElement.clientWidth;
              const contentWidth = Math.min(1440, available - 96);
              expect(grid.getBoundingClientRect().width).to.equal(contentWidth);
              expect(tracks[0]).to.be.closeTo(contentWidth / 5, 0.5);
            }
          });
          cy.get('.footer-independence').should(($line) => {
            const line = $line[0];
            expect(line.getBoundingClientRect().width).to.equal(
              line.parentElement!.getBoundingClientRect().width,
            );
          });
          cy.get('footer').then(($footer) => {
            const footer = $footer[0];
            const background = luminance(
              getComputedStyle(footer).backgroundColor,
            );
            expect(getComputedStyle(footer).backgroundColor).to.equal(
              'rgb(7, 11, 23)',
            );
            for (const text of footer.querySelectorAll('a, h2, p')) {
              const style = getComputedStyle(text);
              const foreground = luminance(style.color);
              expect(
                (Math.max(background, foreground) + 0.05) /
                  (Math.min(background, foreground) + 0.05),
                text.textContent!,
              ).to.be.at.least(4.5);
              expect(text.scrollWidth, text.textContent!).to.be.at.most(
                text.clientWidth + 1,
              );
            }
          });
          cy.get('footer a').each(($a) => {
            expect($a.attr('href')).not.to.match(/^(#|$)/);
            expect($a[0].getBoundingClientRect().height).to.be.at.least(44);
          });
          cy.get('footer a[href$="/dreps/notes"]').should('not.exist');
          cy.get('.footer-link')
            .first()
            .focus()
            .should('be.focused')
            .and('have.css', 'outline-style', 'solid');
          cy.get('footer').should(($footer) => {
            const footer = $footer[0];
            expect(footer.scrollWidth).to.be.at.most(footer.clientWidth);
            for (const element of footer.querySelectorAll(
              'a, h2, p, .footer-grid, .footer-brand',
            )) {
              const rect = element.getBoundingClientRect();
              expect(rect.left).to.be.at.least(0);
              expect(rect.right).to.be.at.most(width);
            }
          });
        });
      }
    }
  }
});
