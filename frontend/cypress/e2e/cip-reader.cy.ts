import workstreams from '../../content/workstreams.en.json';

describe('CIP-1694 reader', () => {
  for (const width of [375, 768, 1024, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`keeps source, contents and document readable at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit('/en/learn/cip-1694', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('nav[aria-label="Contents"] [aria-current="location"]', {
          timeout: 10000,
        }).should('exist');
        cy.get('.cip-markdown h2').should('have.length.at.least', 8);
        cy.get('.cip-reader h1').should('have.length', 1);
        cy.get('nav[aria-label="Contents"] a').each(($link) =>
          cy.get($link.attr('href')!).should('exist'),
        );
        cy.get('.cip-body').then(($body) => {
          const body = $body[0].getBoundingClientRect();
          expect(body.width).to.be.at.most(721);
          cy.get('[data-cip-source]').then(($source) => {
            const source = $source[0].getBoundingClientRect();
            if (width >= 1536) {
              expect(source.left).to.be.greaterThan(body.right);
              expect(source.width).to.be.closeTo(296, 1);
              expect(body.left + body.width / 2).to.be.closeTo(
                $body[0].ownerDocument.documentElement.clientWidth / 2,
                1,
              );
              cy.get('.cip-contents').then(($contents) => {
                expect($contents[0].getBoundingClientRect().left).to.be.closeTo(
                  48,
                  1,
                );
                expect(
                  $contents[0].getBoundingClientRect().width,
                ).to.be.closeTo(256, 1);
              });
            } else expect(source.bottom).to.be.at.most(body.top);
          });
        });
        cy.get('.cip-body').then(($body) =>
          cy
            .get('[data-cip-source]')
            .then(($source) =>
              expect(
                $body[0].compareDocumentPosition($source[0]) &
                  Node.DOCUMENT_POSITION_FOLLOWING,
              ).not.to.equal(0),
            ),
        );
        cy.get('.cip-markdown table th')
          .first()
          .invoke('text')
          .should('not.be.empty');
        if (width === 375 || width === 1536)
          cy.screenshot(`cip-reader-${width}-${theme}`, {
            capture: 'viewport',
          });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.get('.cip-markdown pre')
          .last()
          .scrollIntoView()
          .then(($pre) => {
            expect($pre[0].scrollWidth).to.be.greaterThan($pre[0].clientWidth);
            expect(getComputedStyle($pre[0]).overflowX).to.equal('auto');
          });
      });
    }
  }
  // Source loading/error/stale variants are covered in CipReader.test.tsx;
  // the production route never exposes development query-string state controls.
  it('marks the current section while scrolling', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/learn/cip-1694');
    cy.get('nav[aria-label="Contents"] [aria-current="location"]', {
      timeout: 10000,
    }).should('exist');
    cy.get('#specification').scrollIntoView();
    cy.get('nav[aria-label="Contents"] a[href="#specification"]').should(
      'have.attr',
      'aria-current',
      'location',
    );
  });
});

describe('Ongoing workstreams', () => {
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`is readable and current in the contents rail at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit('/en/learn/cip-1694', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        // The document streams separately from the appended sections.
        cy.get('main', { timeout: 10000 }).should(($main) => {
          expect($main.find('.cip-markdown')).to.be.visible;
          expect(
            $main.find('nav[aria-label="Contents"] [aria-current="location"]')
              .length,
          ).to.be.greaterThan(0);
        });
        cy.get('nav[aria-label="Contents"] a[href="#ongoing-workstreams"]')
          .should('have.length', 1)
          .click();
        cy.get('#ongoing-workstreams').should('be.visible');
        cy.get(
          'nav[aria-label="Contents"] a[href="#ongoing-workstreams"]',
        ).should('have.attr', 'aria-current', 'location');
        cy.get('section[aria-labelledby="ongoing-workstreams"]').within(() => {
          cy.get('h3').should('have.length', 7);
          cy.get('article').should('have.length', 42);
          cy.contains(`Compiled on ${workstreams.compiled}.`).should('exist');
          cy.contains('a', 'Read the constitution').should(
            'have.attr',
            'href',
            '/en/learn/cardano-governance-constitution',
          );
          cy.get('article')
            .first()
            .within(() => {
              cy.get('header > span').then(($badge) =>
                cy.get('h4').then(($title) => {
                  expect(
                    $badge[0].getBoundingClientRect().bottom,
                  ).to.be.at.most($title[0].getBoundingClientRect().top);
                }),
              );
            });
        });
        cy.get('#ongoing-workstreams').scrollIntoView({
          offset: { top: -120, left: 0 },
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`workstreams-${width}-${theme}`, { capture: 'viewport' });
      });
    }
  }
  it('keeps English content and a localized constitution route in Japanese', () => {
    cy.visit('/ja/learn/cip-1694');
    cy.get('section[aria-labelledby="ongoing-workstreams"]').should(
      'have.attr',
      'lang',
      'en',
    );
    cy.contains('a', 'Read the constitution').should(
      'have.attr',
      'href',
      '/ja/learn/cardano-governance-constitution',
    );
    cy.get('nav[aria-label]')
      .contains('a', 'Ongoing workstreams')
      .should('have.attr', 'href', '#ongoing-workstreams');
  });
});
