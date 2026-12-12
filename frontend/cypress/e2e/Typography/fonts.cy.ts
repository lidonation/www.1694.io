describe('self-hosted type foundation', () => {
  for (const locale of ['en', 'de']) {
    it(`${locale} uses local fonts without activating either CJK pair`, () => {
      const remoteFonts: string[] = [];
      cy.intercept(
        /https:\/\/fonts\.(googleapis|gstatic)\.com\//,
        (request) => {
          remoteFonts.push(request.url);
        },
      );
      cy.visit(`/${locale}`);
      cy.document().then(async (document) => {
        await document.fonts.ready;
        const style = document.defaultView!.getComputedStyle(
          document.documentElement,
        );
        expect(style.fontFamily).to.contain('Source Sans 3');
        expect(style.getPropertyValue('--font-noto-sans-jp')).to.eq('');
        expect(style.getPropertyValue('--font-noto-sans-sc')).to.eq('');
        expect(remoteFonts).to.deep.eq([]);
        expect(document.documentElement.className).not.to.match(/poppins/i);
      });
    });
  }

  for (const [width, size, line] of [
    [375, 34, 40],
    [1280, 48, 56],
  ]) {
    it(`renders the type scale at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/en');
      cy.fixture('typography.html').then((html: string) => {
        cy.document().then((document) => {
          document.body.insertAdjacentHTML('beforeend', html);
        });
      });
      cy.get('#typography-fixture .type-title-2xl')
        .should('have.css', 'font-size', `${size}px`)
        .and('have.css', 'font-weight', '600')
        .should(($element) => {
          expect(parseFloat($element.css('line-height'))).to.be.closeTo(
            line,
            0.01,
          );
        });
      cy.get('#typography-fixture .type-prose-h5').should(
        'have.css',
        'font-size',
        '16px',
      );
      cy.get('#typography-fixture .type-mono').should(
        'have.css',
        'font-variant-numeric',
        'tabular-nums',
      );
    });
  }

  for (const [locale, suffix, text] of [
    ['ja', 'jp', '日本語の本文'],
    ['zh', 'sc', '简体中文正文'],
  ]) {
    it(`${locale} loads its own CJK faces when applied manually until #251`, () => {
      cy.visit('/en');
      cy.fixture('typography.html').then((html: string) => {
        cy.document().then(async (document) => {
          const properties = ['serif', 'sans'].map(
            (family) => `--font-noto-${family}-${suffix}`,
          );
          const classes: string[] = [];
          for (const sheet of Array.from(document.styleSheets)) {
            for (const rule of Array.from(sheet.cssRules)) {
              const styleRule = rule as CSSStyleRule;
              if (
                styleRule.style &&
                properties.some((property) =>
                  styleRule.style.getPropertyValue(property),
                )
              ) {
                classes.push(styleRule.selectorText.slice(1));
              }
            }
          }
          expect(classes).to.have.length(2);
          document.documentElement.lang = locale;
          document.documentElement.classList.add(...classes);
          document.body.insertAdjacentHTML('beforeend', html);
          document.querySelector(
            '#typography-fixture .type-body',
          )!.textContent = text;
          document.querySelector(
            '#typography-fixture .type-title-2xl',
          )!.textContent = text;
          document.body.getBoundingClientRect();
          await document.fonts.ready;
          const family = `Noto Sans ${suffix.toUpperCase()}`;
          expect(
            Array.from(document.fonts).some(
              (font) =>
                font.family.includes(family) && font.status === 'loaded',
            ),
          ).to.eq(true);
          const title = `Noto Serif ${suffix.toUpperCase()}`;
          expect(
            Array.from(document.fonts).some(
              (font) => font.family.includes(title) && font.status === 'loaded',
            ),
          ).to.eq(true);
        });
      });
      cy.get('#typography-fixture .type-body').should(($element) => {
        expect(parseFloat($element.css('line-height'))).to.be.closeTo(
          27.2,
          0.01,
        );
      });
      cy.get('#typography-fixture .type-label').should(
        'have.css',
        'line-height',
        '20px',
      );
    });
  }
});
