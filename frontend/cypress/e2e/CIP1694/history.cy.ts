import type axe from 'axe-core';

describe('CIP-1694 historical conversation', () => {
  for (const width of [320, 375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`appends archived comments without jumping at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        const github: string[] = [];
        cy.intercept({ hostname: 'api.github.com' }, (request) => {
          github.push(request.url);
          request.destroy();
        });
        cy.intercept('GET', '/api/cip1694/history?page=2').as('next');
        cy.visit('/en/learn/cip-1694', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('.cip-history article').should('have.length', 20);
        cy.get(
          'nav[aria-label="Contents"] a[href="#history-of-the-conversation"]',
        ).should('exist');
        cy.get('.cip-history')
          .should('contain.text', 'Closed')
          .and('contain.text', '753')
          .and('contain.text', '1 July 2024');
        cy.get('.cip-history article').first().as('first');
        let before: number | undefined;
        cy.document().then((doc) => {
          doc.addEventListener(
            'pointerdown',
            (event) => {
              if ((event.target as Element).closest('.cip-history button'))
                before = doc.defaultView!.scrollY;
            },
            { capture: true },
          );
        });
        cy.contains('.cip-history button', 'Show the next 20 of 753').click();
        cy.wait('@next').its('response.statusCode').should('eq', 200);
        cy.get('.cip-history article').should('have.length', 40);
        cy.window().should((after) =>
          expect(Math.abs(after.scrollY - (before ?? NaN))).to.be.lessThan(3),
        );
        cy.get('@first').then((first) =>
          cy
            .get('.cip-history article')
            .first()
            .then((current) => expect(current[0]).to.equal(first[0])),
        );
        cy.contains('.cip-history button', '(713 remaining)').should('exist');
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(
            doc.documentElement.clientWidth,
          );
          expect(github).to.deep.equal([]);
        });
        if (width === 375 || width === 1536) {
          cy.get('#history-of-the-conversation').scrollIntoView({
            offset: { top: -160, left: 0 },
          });
          cy.screenshot(`conversation-history-${width}-${theme}`, {
            capture: 'viewport',
          });
        }
      });
    }
  }
  it('keeps loaded cards on an error and retries the same page', () => {
    cy.intercept(
      { method: 'GET', url: '/api/cip1694/history?page=2', times: 1 },
      { statusCode: 502 },
    );
    cy.visit('/en/learn/cip-1694');
    cy.contains('.cip-history button', 'Show the next').click();
    cy.get('.cip-history [role="alert"]').should('be.visible');
    cy.get('.cip-history article').should('have.length', 20);
    cy.contains('.cip-history button', 'Show the next').click();
    cy.get('.cip-history article').should('have.length', 40);
    cy.get('.cip-history [role="alert"]').should('not.exist');
    cy.contains('.cip-history a', 'Read the original pull request').should(
      'have.attr',
      'target',
      '_blank',
    );
  });
  it('has no serious or critical automated accessibility findings in either theme', () => {
    for (const theme of ['light', 'dark']) {
      cy.visit('/en/learn/cip-1694', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('.cip-history article').should('have.length', 20);
      cy.readFile('node_modules/axe-core/axe.min.js').then((source) =>
        cy.window().then((win) => win.eval(source)),
      );
      cy.window().then(async (win) => {
        const engine = (win as unknown as { axe: typeof axe }).axe;
        const result = await engine.run('.cip-history');
        expect(
          result.violations.filter((v) =>
            ['serious', 'critical'].includes(v.impact ?? ''),
          ),
        ).to.deep.equal([]);
      });
    }
  });
});
