import 'cypress-axe';
import { staysInView } from '../../support/stickyRail';
import { stubSignedOutProposalReads } from '../../support/proposalStubs';

// axe audits can exceed the global 2s command budget on shared CI workers.
const auditBudget = { defaultCommandTimeout: 10000 };
describe('Off-chain proposal frame (#383)', auditBudget, () => {
  beforeEach(() => {
    stubSignedOutProposalReads();
    cy.intercept('GET', '**/actions-proposals/20/poll/tally', {
      statusCode: 404,
      body: {},
    }).as('noPoll');
    cy.intercept('GET', '**/actions-proposals/freshness?*', {
      stale: true,
      final: false,
    });
    cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
      proposals: 4,
      funded_proposals: 2,
      completed_proposals: 1,
    });
  });
  it('keeps proposal navigation and the complete decision/source stack beside the reader', () => {
    cy.viewport(1600, 480);
    cy.visit('/en/cardano-governance-proposals/20');
    const decision = '[data-slot="decision-stack"]';
    const sources = '[data-slot="source-stack"]';
    cy.get(decision).parent().find(sources).should('exist');
    staysInView('[data-reading-rail]');
    cy.scrollTo('top');
    staysInView('nav:has(a[href="#problem"])');
    cy.viewport(390, 844);
    cy.get(decision).should(([card]) => {
      const doc = card.ownerDocument;
      const body = doc.querySelector('[data-slot="proposal-body"]')!;
      expect(card.getBoundingClientRect().bottom).to.be.at.most(
        body.getBoundingClientRect().top,
      );
      expect(body.getBoundingClientRect().bottom).to.be.at.most(
        doc.querySelector(sources)!.getBoundingClientRect().top,
      );
    });
  });

  it('scrolls the risk register without squeezing its columns or losing its header', () => {
    cy.viewport(390, 700);
    cy.visit('/en/cardano-governance-proposals/20');
    const region =
      '[data-slot="proposal-body"] [role="region"][aria-label="Table"]';
    cy.get(region).should('have.attr', 'tabindex', '0');
    cy.get(region).scrollIntoView();
    cy.get(region).should(([scroller]) => {
      expect(
        scroller.scrollWidth,
        'table overflows horizontally',
      ).to.be.greaterThan(scroller.clientWidth);
      expect(
        scroller.scrollHeight,
        'table overflows vertically',
      ).to.be.greaterThan(scroller.clientHeight);
      expect(scroller.ownerDocument.documentElement.scrollWidth).to.be.at.most(
        390,
      );
      const likelihood = scroller.querySelector('th:nth-child(2)')!;
      expect(likelihood.textContent).to.equal('Likelihood');
      const text = scroller.ownerDocument.createRange();
      text.selectNodeContents(likelihood);
      expect(text.getClientRects().length, 'header stays on one line').to.equal(
        1,
      );
    });
    cy.get(region).scrollTo('bottomRight');
    cy.get(region).should(([scroller]) => {
      expect(scroller.scrollTop).to.be.greaterThan(0);
      expect(scroller.scrollLeft).to.be.greaterThan(0);
      const header = scroller.querySelector('thead')!;
      const mitigation = header.querySelector('th:last-child')!;
      const bodyCell = scroller.querySelector('tbody td:last-child')!;
      expect(header.getBoundingClientRect().top).to.be.closeTo(
        scroller.getBoundingClientRect().top,
        1,
      );
      expect(mitigation.getBoundingClientRect().left).to.equal(
        bodyCell.getBoundingClientRect().left,
      );
    });
  });

  for (const width of [390, 1280]) {
    it(`keeps the built-in costs header visible while scrolling at ${width}px`, () => {
      cy.viewport(width, 700);
      cy.visit('/en/cardano-governance-proposals/20');
      const costs = '#costs [data-table-scroll]';
      cy.get(costs).should('have.attr', 'tabindex', '0');
      cy.get(costs).scrollIntoView();
      cy.get(costs).should(([scroller]) => {
        expect(scroller.scrollHeight).to.be.greaterThan(scroller.clientHeight);
        if (width === 390)
          expect(scroller.scrollWidth).to.be.greaterThan(scroller.clientWidth);
        expect(
          scroller.ownerDocument.documentElement.scrollWidth,
        ).to.be.at.most(width);
      });
      cy.get(costs).scrollTo('bottom');
      cy.get(costs).should(([scroller]) => {
        expect(scroller.scrollTop).to.be.greaterThan(0);
        const header = scroller.querySelector('thead')!;
        expect(header.getBoundingClientRect().top).to.be.closeTo(
          scroller.getBoundingClientRect().top + scroller.clientTop,
          1,
        );
      });
    });
  }

  for (const width of [320, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`reads safely at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/cardano-governance-proposals/20', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.wait('@noPoll').its('response.statusCode').should('equal', 404);
        cy.get('article[data-proposal-state="found"] h1')
          .should('have.length', 1)
          .and('contain', 'Libraries for all');
        cy.get('[data-slot="proposal-body"] h4').should('contain', 'Heading');
        cy.get('[data-slot="proposal-body"] img').should('not.exist');
        cy.contains('No DRep poll has been published').should('be.visible');
        cy.get('article[data-proposal-state] a')
          .contains('Safe source')
          .should('have.attr', 'target', '_blank');
        cy.get('article[data-proposal-state]').then(($article) =>
          expect($article[0].scrollWidth).to.be.at.most(
            $article[0].clientWidth,
          ),
        );
        cy.get('nav[aria-label="On this page"]').should(
          width >= 1536 ? 'be.visible' : 'not.be.visible',
        );
        cy.get('[data-slot="source-stack"]').should(($column) => {
          if (width >= 1024) {
            const rail = $column[0].closest<HTMLElement>(
              '[data-reading-rail]',
            )!;
            expect(Math.round(rail.getBoundingClientRect().width)).to.equal(
              width >= 1536 ? 416 : 300,
            );
            // A classic scrollbar uses some of the rail's width; the cards
            // fill the remaining space without clipping or horizontal scroll.
            expect(
              Math.round($column[0].getBoundingClientRect().width),
            ).to.equal(rail.clientWidth);
            expect(rail.scrollWidth).to.equal(rail.clientWidth);
          }
        });
        cy.injectAxe();
        cy.checkA11y('article[data-proposal-state]');
        if (width === 1280)
          cy.screenshot(`proposal-production-${theme}`, {
            capture: 'viewport',
          });
      });
    }
  it('distinguishes upstream failure from missing and repeats the request on Try again', () => {
    cy.intercept('GET', '**/actions-proposals/503', {
      fixture: 'proposal-detail.json',
    }).as('retry');
    cy.visit('/en/cardano-governance-proposals/503', {
      failOnStatusCode: false,
    });
    cy.contains('This proposal could not be loaded').should('be.visible');
    cy.contains('button', 'Try again').click();
    cy.wait('@retry');
    cy.contains('h1', 'Libraries for all').should('be.visible');
    cy.request({
      url: '/en/cardano-governance-proposals/404',
      failOnStatusCode: false,
    })
      .its('status')
      .should('equal', 404);
  });
  it('old bookmarks redirect once to the canonical destination', () => {
    cy.request({ url: '/en/proposals/20', followRedirect: false }).then(
      (response) => {
        expect(response.status).to.equal(308);
        expect(String(response.headers.location)).to.contain(
          '/en/cardano-governance-proposals/20',
        );
      },
    );
  });
});
