import de from '../../messages/de.json';
import en from '../../messages/en.json';
import vi from '../../messages/vi.json';
import { fixtureStake, stubAccountReads } from '../support/accountFixtures';
import { nativeEnter } from '../support/nativeKeyboard';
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
        nativeEnter();
        cy.get('@copyAddress').should(
          'have.been.calledWith',
          response.donations.data.rows[1].wallets[0].address,
        );
        cy.get('@copy').should('be.focused');
        cy.contains(`${donors} [role="status"]:visible`, 'Copied').should(
          'be.visible',
        );
        cy.contains(
          `${donors} button:visible`,
          /^Is (this|one of these) yours\?$/,
        ).should('be.visible');
        cy.contains(
          `${donors} button`,
          /Add your name|Manage your name/,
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
      nativeEnter();
      cy.focused().should('have.attr', 'href').and('include', firstRevealed);
    });
  }
  for (const [locale, width, copy] of [
    ['en', 375, en],
    ['en', 1280, en],
    ['de', 375, de],
    ['vi', 375, vi],
  ] as const) {
    it(`${locale} at ${width}px: a donor names a donation with a signed message, then removes the name`, () => {
      const data = structuredClone(response);
      const row = data.donations.data.rows[1];
      row.wallets[1].stakeAddress = fixtureStake;
      const message = [
        '1694.io: control of a wallet that paid a treasury donation',
        'Site: https://preview.1694.io',
        'Network: Cardano preview',
        'Name: Kijani Labs (ent_7q4km2xd)',
        `Donation: ${row.reference}`,
        `Stake address: ${fixtureStake}`,
        'Nonce: 03b015cf01b7d1ba67e96d027b668c00',
        'Issued: 2026-12-03T09:20:00Z',
        'Expires: 2026-12-03T09:30:00Z',
        'Sign this only on 1694.io.',
      ].join('\n');
      const challengeId = '6f1c1e57-0d7a-4c1b-9a51-0d1c0f6e2a10';
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/analytics/treasury?*', data);
      cy.intercept('GET', '**/auth/session', {
        stakeKey: fixtureStake,
        loginMethod: 'cardano_signer',
        expiresAt: '2099-01-01T00:00:00.000Z',
      });
      stubAccountReads();
      cy.intercept('GET', '**/donor-names/names', [
        {
          source: { entityId: 'ent_7q4km2xd' },
          name: 'Kijani Labs',
          id: 'ent_7q4km2xd',
          href: '/cardano-treasury-funded-entities/kijani-labs',
        },
      ]);
      cy.intercept('GET', '**/donor-names/mine', [
        {
          reference: row.reference,
          transaction: row.transaction,
          amount: row.amount,
          date: row.occurredAt,
          epoch: row.epoch,
          otherWallets: 1,
          state: 'no_name',
          name: null,
          provedAt: null,
        },
      ]);
      cy.intercept('POST', '**/donor-names/challenge', (req) => {
        expect(req.body).to.deep.equal({
          source: { entityId: 'ent_7q4km2xd' },
          donations: [row.reference],
        });
        req.reply({
          challengeId,
          stakeAddress: fixtureStake,
          networkId: 0,
          message,
          dataHex: Cypress.Buffer.from(message, 'utf8').toString('hex'),
          issuedAt: '2026-12-03T09:20:00Z',
          expiresAt: '2026-12-03T09:30:00Z',
          replacements: [],
        });
      }).as('challenge');
      cy.intercept('POST', '**/donor-names', (req) => {
        expect(req.body).to.deep.equal({
          challengeId,
          signature: '84ab',
          signatureKey: 'a4ab',
          method: 'signed_message_offline',
        });
        req.reply({
          donations: [row.reference],
          provedAt: '2026-12-03T09:21:00Z',
        });
      }).as('prove');
      cy.intercept('DELETE', `**/donor-names/${row.reference}`, {
        statusCode: 204,
      }).as('remove');
      cy.visit(`/${locale}/analytics?from=670&to=671&view=table`);
      const donors = '#treasury-donations';
      const checkDialogReflow = () => {
        cy.get('[role="dialog"]').should(($dialog) => {
          const dialog = $dialog[0];
          for (const section of [
            dialog,
            ...dialog.querySelectorAll(':scope > div'),
          ]) {
            expect(section.scrollWidth, 'dialog section width').to.be.at.most(
              section.clientWidth + 1,
            );
          }
        });
        cy.get('[role="dialog"] button:visible').each(($button) => {
          const button = $button[0];
          if (!button.textContent?.trim()) return;
          const range = button.ownerDocument.createRange();
          range.selectNodeContents(button);
          const bounds = button.getBoundingClientRect();
          for (const rect of range.getClientRects()) {
            expect(rect.left, 'label left').to.be.at.least(bounds.left - 1);
            expect(rect.right, 'label right').to.be.at.most(bounds.right + 1);
            expect(rect.top, 'label top').to.be.at.least(bounds.top - 1);
            expect(rect.bottom, 'label bottom').to.be.at.most(
              bounds.bottom + 1,
            );
          }
        });
      };
      cy.contains(`${donors} button:visible`, copy.donorLine.addName)
        .as('entry')
        .focus();
      nativeEnter();
      cy.contains('[role="dialog"] h2', copy.donorNaming.chooseTitle);
      checkDialogReflow();
      cy.get('[role="dialog"]').should('contain', 'Kijani Labs');
      cy.get('[role="dialog"] [role="checkbox"]').should(
        'have.attr',
        'aria-checked',
        'true',
      );
      checkAxe('[role="dialog"]');
      cy.screenshot(`donor-naming-${locale}-${width}-choose`, {
        capture: 'viewport',
      });
      cy.contains('[role="dialog"] button', copy.donorNaming.continue).click();
      cy.wait('@challenge');
      cy.contains('[role="dialog"] h2', copy.donorNaming.signTitle);
      checkDialogReflow();
      cy.get('[data-challenge-message]').should(($pre) =>
        expect($pre[0].textContent).to.equal(message),
      );
      cy.get('body').then(($body) =>
        expect($body[0].scrollWidth).to.be.at.most(width),
      );
      checkAxe('[role="dialog"]');
      cy.screenshot(`donor-naming-${locale}-${width}-signed-message`, {
        capture: 'viewport',
      });
      cy.contains('[role="dialog"] button', copy.signedMessage.sign).click();
      cy.contains('[role="dialog"] h2', copy.signedMessage.offlineTitle);
      checkDialogReflow();
      cy.get('[role="dialog"] input[type=file]').selectFile(
        {
          contents: Cypress.Buffer.from(
            JSON.stringify({ COSE_Sign1_hex: '84ab', COSE_Key_hex: 'a4ab' }),
          ),
          fileName: 'signature.json',
        },
        { force: true },
      );
      cy.wait('@prove');
      cy.contains('[role="dialog"] h2', copy.donorNaming.namedTitle);
      checkDialogReflow();
      cy.get('[role="dialog"]').should(
        'contain',
        copy.donorLine.signedMessageOffline,
      );
      cy.screenshot(`donor-naming-${locale}-${width}-named`, {
        capture: 'viewport',
      });
      cy.contains('[role="dialog"] button', copy.donorNaming.done).click();
      cy.get('[role="dialog"]').should('not.exist');
      cy.contains(`${donors} [data-donor-line]:visible`, 'Kijani Labs')
        .should('contain', copy.donorLine.signedMessageOffline)
        .contains('button', copy.donorLine.manageName)
        .should('be.focused')
        .click();
      cy.contains('[role="dialog"] h2', copy.donorNaming.removeTitle);
      checkDialogReflow();
      cy.contains(
        '[role="dialog"] button',
        copy.donorNaming.removeConfirm,
      ).click();
      cy.wait('@remove');
      cy.contains('[role="dialog"] h2', copy.donorNaming.removedTitle);
      checkDialogReflow();
      cy.contains('[role="dialog"] button', copy.donorNaming.done).click();
      cy.get(`${donors}`).should('not.contain', 'Kijani Labs');
      cy.contains(`${donors} button:visible`, copy.donorLine.addName).should(
        'be.focused',
      );
      cy.screenshot(`donor-naming-${locale}-${width}`, { capture: 'viewport' });
    });
  }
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

function checkAxe(selector = '[data-analytics]') {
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
      ).axe.run(win.document.querySelector(selector)!, {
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
