import { fixtureStake, stubAccountReads } from '../support/accountFixtures';
import response from '../fixtures/treasury-analytics.json';
import metrics from '../fixtures/governance-outlook.json';
import type { AxeResults } from 'axe-core';

describe('Treasury analytics', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 671 });
    cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
    cy.intercept('GET', '**/misc/metrics', {
      ...metrics,
      epoch: 671,
      chainEpoch: 671,
      updatedAt: new Date().toISOString(),
    });
    cy.intercept('GET', '**/analytics/treasury?*', response).as('treasury');
  });
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: nine cards, charts and mobile tables reflow`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/analytics?from=670&to=671', {
          onBeforeLoad(win) {
            Object.defineProperty(win.navigator, 'clipboard', {
              configurable: true,
              value: { writeText: cy.stub().as('copyAddress').resolves() },
            });
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.wait('@treasury').its('request.url').should('include', 'from=670');
        cy.get('[data-chart-card]').should('have.length', 9);
        cy.get('#treasury-flow [data-chart-svg]').should('have.length', 2);
        cy.get('#treasury-withdrawals [data-line]')
          .invoke('attr', 'd')
          .should('include', 'H');
        cy.get('body').then(($body) =>
          expect($body[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`treasury-${width}-${theme}-charts`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Tables').click();
        cy.location('search').should('include', 'view=table');
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.get('[data-chart-svg]').should('not.exist');
        cy.get('#treasury-donations')
          .find('td, dd')
          .filter(':visible')
          .should('contain', 'Deposit not returned');
        const donors = '#treasury-donations';
        cy.get(`${donors} [data-donor-line]:visible`).should('have.length', 6);
        cy.get(`${donors} a[href="/en/entities/baobab"]:visible`)
          .should('be.visible')
          .then(($link) => {
            const node = $link[0];
            expect(node.getBoundingClientRect().height).to.be.greaterThan(
              parseFloat(getComputedStyle(node).lineHeight),
            );
            expect(getComputedStyle(node).textOverflow).not.to.eq('ellipsis');
            expect(getComputedStyle(node).wordBreak).not.to.eq('break-all');
            expect(node.scrollWidth).to.be.at.most(node.clientWidth + 1);
          });
        cy.get(`${donors} [data-donor-line]:visible`)
          .first()
          .should('not.contain', 'addr');
        cy.contains(
          `${donors} [data-donor-line]:visible`,
          'Mwangaza Governance',
        )
          .should('contain', 'Last confirmed')
          .and('not.contain', 'Proved');
        cy.get(`${donors} button:visible`)
          .filter('[aria-label^="Copy address"]')
          .first()
          .as('copy')
          .focus();
        pressNativeEnter();
        cy.get('@copyAddress').should(
          'have.been.calledWith',
          response.donations.data.rows[1].wallets[0].address,
        );
        cy.get('@copy').should('be.focused');
        cy.contains(`${donors} [role="status"]:visible`, 'Copied').should(
          'be.visible',
        );
        cy.contains(
          `${donors} button`,
          /Is.*yours|Add your name|Manage your name/,
        ).should('not.exist');
        if (width < 768) {
          cy.get(`${donors} table`).should('not.be.visible');
          cy.contains(`${donors} dt:visible`, 'Paid from').should('be.visible');
        } else {
          cy.get(`${donors} th:visible`).should('have.length', 3);
          cy.get(`${donors} th:visible`).eq(1).should('have.text', 'Paid from');
        }
        cy.get('#treasury-groups a').should(
          'have.attr',
          'href',
          '/en/cardano-mbos-groups/intersect',
        );
        cy.get('body').then(($body) =>
          expect($body[0].scrollWidth).to.be.at.most(width),
        );
        checkAxe();
        cy.screenshot(`treasury-${width}-${theme}-tables`, {
          capture: 'fullPage',
        });
      });
    }
  }
  for (const width of [375, 1280]) {
    it(`moves focus to the first newly shown donation at ${width}px`, () => {
      const data = structuredClone(response);
      const rows = data.donations.data.rows;
      const firstRevealed = 'e'.repeat(64);
      rows.push(
        ...['f'.repeat(64), '1'.repeat(64), firstRevealed].map((hash) => ({
          ...rows[1],
          reference: hash,
          transaction: hash,
        })),
      );
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/analytics/treasury?*', data);
      cy.visit('/en/analytics?from=670&to=671&view=table');
      cy.contains('#treasury-donations button', 'Show all 7 donations').focus();
      pressNativeEnter();
      cy.focused().should('have.attr', 'href').and('include', firstRevealed);
    });
  }
  it('a restored matching session is marked without rendering unwired naming actions', () => {
    const data = structuredClone(response);
    data.donations.data.rows[1].wallets[1].stakeAddress = fixtureStake;
    cy.intercept('GET', '**/analytics/treasury?*', data);
    cy.intercept('GET', '**/auth/session', {
      stakeKey: fixtureStake,
      loginMethod: 'cardano_signer',
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    stubAccountReads();
    cy.visit('/en/analytics?from=670&to=671&view=table');
    cy.get('#treasury-donations').should(
      'contain',
      'Paid from the wallet you are signed in with',
    );
    cy.contains(
      '#treasury-donations button',
      /Add your name|Manage your name/,
    ).should('not.exist');
  });
  it('a failed source leaves independent cards and figures available', () => {
    cy.intercept('GET', '**/analytics/treasury?*', {
      ...response,
      pots: { ...response.pots, status: 'unavailable', data: null },
    }).as('partial');
    cy.visit('/en/analytics?from=670&to=671');
    cy.wait('@partial');
    cy.get('[data-chart-card]').should('have.length', 9);
    cy.get('#treasury-balance').contains('This chart could not be loaded');
    cy.get('#treasury-donations [data-chart-svg]').should('exist');
    cy.get('[aria-labelledby=analytics-figures]').should('contain', '—');
  });
});

function checkAxe() {
  cy.readFile('node_modules/axe-core/axe.min.js').then((source) => {
    cy.window().then(async (win) => {
      const script = win.document.createElement('script');
      script.textContent = source;
      win.document.head.append(script);
      const result = await (
        win as typeof win & {
          axe: {
            run: (element: Element, options: unknown) => Promise<AxeResults>;
          };
        }
      ).axe.run(win.document.querySelector('[data-analytics]')!, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
        },
      });
      expect(
        result.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => ({
            id: v.id,
            nodes: v.nodes.map((n) => n.target),
          })),
      ).to.deep.equal([]);
    });
  });
}

function pressNativeEnter() {
  // Cypress.press omits Enter's text event, so native buttons do not activate.
  for (const type of ['keyDown', 'keyUp']) {
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          ...(type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}),
        },
      }),
    );
  }
}
