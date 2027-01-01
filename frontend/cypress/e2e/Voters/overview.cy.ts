import 'cypress-axe';
import { motionSettled } from '../../support/axe';
import { bech32 } from 'bech32';
import { setThemePreference } from '../../support/accountFixtures';

const address = bech32.encode(
  'stake_test',
  bech32.toWords(Uint8Array.from([224, ...Array(28).fill(42)])),
  128,
);
const id = bech32.encode(
  'drep',
  bech32.toWords(Uint8Array.from([34, ...Array(28).fill(171)])),
  128,
);
const fixture = {
  address,
  stake_address: address,
  total_stake: 2960000,
  drep_id: id,
  isDelegated: true,
  history_available: true,
  current_delegation: { kind: 'drep', drep_id: id, source: 'blockfrost' },
  delegationHistory: [
    {
      event_id: '2',
      drep_id: 'drep_always_abstain',
      is_current: false,
      timestamp: '2025-11-02T12:00:00Z',
      delegation_epoch: 548,
      tx_hash: 'ab'.repeat(32),
    },
    {
      event_id: '1',
      drep_id: id,
      drep_name: 'Ada Lovelace — a long public name to test reflow',
      is_current: true,
      timestamp: '2026-03-14T12:00:00Z',
      delegation_epoch: 571,
      tx_hash: 'cd'.repeat(32),
    },
  ],
};
const api = () => Cypress.expose('backendUrl') as string;
const path = `/en/voters/${address}`;
const earlyPayment = {
  id: 'mir-treasury-341-round',
  pot: 'treasury',
  epoch: 341,
  test: false,
  firstPaidAt: '2022-05-27T10:00:00Z',
  lastPaidAt: '2022-05-27T10:00:00Z',
  paid: '5250000',
  purposeConfirmed: false,
  purpose: null,
  sources: [],
};
const earlyPayments = (payments: object[]) =>
  cy.intercept('GET', `${api()}/voters/${address}/payments-before-governance`, {
    payments,
  });

beforeEach(() => {
  earlyPayments([]);
});

for (const width of [320, 375, 768, 1024, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`keeps voter overview readable at ${width}px in ${theme}`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', `${api()}/voters/${address}`, fixture).as('voter');
      earlyPayments([
        earlyPayment,
        {
          ...earlyPayment,
          id: 'mir-reserves-285-round',
          pot: 'reserves',
          epoch: 285,
          firstPaidAt: '2021-08-19T21:44:51Z',
          lastPaidAt: '2021-08-20T08:00:00Z',
        },
      ]);
      cy.visit(path, {
        onBeforeLoad(win) {
          setThemePreference(win, theme);
        },
      });
      cy.wait('@voter');
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.get('main h1')
        .should('have.length', 1)
        .and('have.attr', 'aria-label', address);
      cy.contains('h2', 'Overview').should('have.class', 'sr-only');
      cy.contains('Live stake').should('be.visible');
      cy.contains('Epoch 571')
        .should('be.visible')
        .and('have.css', 'font-size', '18px');
      cy.contains('March 14, 2026').should('be.visible');
      cy.get('nav[aria-label="Voter navigation"] a')
        .first()
        .should('have.attr', 'aria-current', 'page');
      cy.get('[aria-labelledby="voter-early-payments"]')
        .should('contain.text', 'paid to this address as rewards')
        .find(width < 768 ? 'ul li' : 'tbody tr')
        .should('have.length', 2);
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        const grid = doc.querySelector('#voter-overview + div')!;
        const children = [...grid.children].map((child) =>
          child.getBoundingClientRect(),
        );
        if (width === 1536)
          expect(children[0].right).to.be.lessThan(children[1].left);
        else expect(children[1].top).to.be.greaterThan(children[0].bottom);
      });
      motionSettled();
      cy.injectAxe();
      cy.checkA11y('main');
      if (width === 375)
        cy.get('main h1').invoke('outerHeight').should('be.lessThan', 42);
      const rows =
        width < 768
          ? '#voter-history ~ ul li'
          : '#voter-history ~ div tbody tr';
      cy.get(rows).should('have.length', 2);
      cy.get(rows).last().should('contain.text', 'Current');
      cy.get('main a[target="_blank"]:visible').each(($a) => {
        expect($a.attr('rel')).to.eq('noopener noreferrer');
        expect($a.attr('aria-label')).to.contain(
          'on Cardanoscan, opens in a new tab',
        );
        expect($a.attr('href')).to.contain(
          'preview.cardanoscan.io/transaction/',
        );
      });
      cy.get('button[aria-label="Copy stake address"]')
        .focus()
        .should('have.focus');
      cy.get('nav[aria-label="Voter navigation"] a')
        .last()
        .focus()
        .should('have.focus');
      cy.screenshot(`voter-${width}-${theme}`, {
        capture: 'fullPage',
        disableTimersAndAnimations: false,
      });
    });
  }
}

it('recovers from a failed request instead of showing empty history', () => {
  let failed = true;
  cy.intercept('GET', `${api()}/voters/${address}`, (req) =>
    req.reply(
      failed
        ? { statusCode: 503, body: {} }
        : { statusCode: 200, body: fixture },
    ),
  );
  cy.visit(path);
  cy.contains('Could not load voter').should('be.visible');
  cy.contains('Never delegated').should('not.exist');
  cy.then(() => {
    failed = false;
  });
  cy.contains('button', 'Try again').click();
  cy.contains('h3', 'Delegation history').should('be.visible');
});

it('keeps unknown records and missing balances explicit', () => {
  cy.intercept('GET', `${api()}/voters/${address}`, {
    statusCode: 404,
    body: {},
  });
  cy.visit(path);
  cy.contains('Voter not found').should('be.visible');
  cy.intercept('GET', `${api()}/voters/${address}`, {
    ...fixture,
    total_stake: null,
  });
  cy.reload();
  cy.contains('Live stake').parent().should('contain.text', 'Not available');
});

it('explicitly excludes voter routes from indexing in the raw response', () => {
  for (const suffix of ['', '/impact']) {
    cy.request(`${path}${suffix}`).then(({ status, body }) => {
      expect(status).to.eq(200);
      expect(body).to.match(/<meta name="robots" content="noindex, follow"/);
      expect(body).not.to.match(/rel="canonical"/);
      expect(body).not.to.contain('private@example.test');
    });
  }
});

it('changes existing transaction destinations live from the explorer preference', () => {
  cy.intercept('GET', `${api()}/voters/${address}`, fixture);
  cy.visit(path);
  cy.get('main a[target="_blank"]:visible').first().as('transaction');
  cy.get('@transaction')
    .should('have.attr', 'href')
    .and('contain', 'preview.cardanoscan.io/transaction/');
  for (const [explorer, host, pattern, name] of [
    ['cexplorer', 'preview.cexplorer.io', 'tx', 'Cexplorer'],
    ['adastat', 'preview.adastat.net', 'transactions', 'AdaStat'],
    ['cardanoscan', 'preview.cardanoscan.io', 'transaction', 'Cardanoscan'],
  ]) {
    cy.window().then((win) => {
      const value = JSON.stringify({ v: 1, explorer });
      win.localStorage.setItem('1694.preferences', value);
      win.dispatchEvent(
        new win.StorageEvent('storage', {
          key: '1694.preferences',
          newValue: value,
          storageArea: win.localStorage,
        }),
      );
    });
    cy.get('@transaction')
      .should('have.attr', 'href')
      .and('contain', `${host}/${pattern}/`);
    cy.get('@transaction')
      .should('have.attr', 'aria-label')
      .and('contain', name);
    cy.get('main').should('contain.text', `Transactions open in ${name}`);
  }
});
