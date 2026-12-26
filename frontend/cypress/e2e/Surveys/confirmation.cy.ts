import 'cypress-axe';
import { motionSettled } from '../../support/axe';

const survey = `/surveys/${'a'.repeat(64)}/0`;
const page = `/en/cardano-governance-surveys/${'a'.repeat(64)}/0`;
const hash = 'b'.repeat(64);
const stakeKey = 'aa'.repeat(28);
const credential =
  'stake_test1uz42424242424242424242424242424242424242424242s7f0kdw';

let confirmations = 0;

beforeEach(() => {
  confirmations = 0;
  const session = {
    role: 'stakeholder',
    credential,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  };
  cy.intercept('**/auth/governance/session', session);
  cy.intercept('GET', '**/auth/governance/roles', [session]);
  for (const read of ['tally', 'response-records'])
    cy.intercept(`**/surveys/*/*/${read}*`, { statusCode: 503, body: {} });
  // The timeline page is only somewhere to go while the tracker follows along.
  cy.intercept('GET', `${Cypress.expose('backendUrl')}/voters/**`, {
    statusCode: 503,
    body: {},
  });
  cy.intercept('**/surveys/*/*/answer-progress*', { progress: null });
  cy.intercept('GET', /\/surveys\?/, { data: [], next_cursor: null });
  cy.intercept('POST', `**${survey}/**/build`, {
    signing: 'wallet',
    mode: 'self-pay',
    txHash: hash,
    unsignedTx: 'cafe',
    feeLovelace: '190000',
  });
  cy.intercept('POST', '**/voting-center/fees/submit', {
    txHash: hash,
    state: 'submitted',
  }).as('submit');
  cy.intercept('GET', `**/voting-center/fees/${hash}`, (req) =>
    req.reply({
      txHash: hash,
      state: confirmations ? 'confirmed' : 'submitted',
    }),
  );
  cy.intercept('GET', `**/misc/tx/${hash}/status`, (req) =>
    req.reply(
      confirmations
        ? {
            state: 'on_chain',
            block: {
              hash: 'c'.repeat(64),
              height: 12_846_310,
              time: 1_798_000_000,
            },
            confirmations,
          }
        : { state: 'not_found' },
    ),
  ).as('status');
});

function answer() {
  cy.visit(page, {
    onBeforeLoad(win) {
      Object.defineProperty(win, 'cardano', {
        configurable: true,
        value: {
          fixture: {
            name: 'Fixture',
            enable: async () => ({
              getNetworkId: async () => 0,
              getRewardAddresses: async () => [`e0${stakeKey}`],
              getChangeAddress: async () => 'addr_test',
              getUtxos: async () => [],
              signTx: async () => 'cafe',
            }),
          },
        },
      });
    },
  });
  cy.contains('button', 'Answer this survey', { timeout: 30_000 }).click();
  cy.contains('label', 'Yes').click();
  cy.contains('button', /^Review$/).click();
  cy.get('[role=dialog]').within(() => {
    // The review opens on the answers; choosing one moves to the fee step.
    cy.contains('button', /^Yes$/).click();
    cy.contains('button', 'I’ll pay the fee').click();
    cy.contains('button', 'No donation').click();
    cy.contains('button', 'Use Fixture').click();
    cy.contains('button', 'Sign and submit answer').click();
  });
  cy.wait('@submit');
}

it('follows a poll answer from its page to the tracker and back until it settles', () => {
  answer();
  cy.location('pathname').should('equal', `/en/transactions/${hash}`);
  cy.contains('h1', 'Sending your answer').should('be.visible');
  // Nothing about the answer is in the address or the public response.
  cy.location('search').should('equal', '');
  cy.get('meta[name=robots]')
    .should('have.attr', 'content')
    .and('match', /noindex/);
  cy.contains('dd', 'Yes').should('be.visible');
  cy.screenshot('transaction-page-waiting', { capture: 'viewport' });

  cy.contains('a', 'Go to your timeline').click();
  const tracker = 'section[aria-label="Transaction tracker"]';
  cy.get(tracker).should('contain.text', 'Sending your answer');
  cy.then(() => {
    confirmations = 6;
  });
  cy.reload();
  cy.get(tracker).should('contain.text', '6 of 20 confirmations');
  cy.screenshot('transaction-tracker', { capture: 'viewport' });
  // At the end of the page the tracker rests below the footer, never on it.
  cy.scrollTo('bottom');
  cy.get('footer').then(($footer) =>
    cy
      .get(tracker)
      .should(($tracker) =>
        expect($tracker[0].getBoundingClientRect().top).to.be.at.least(
          $footer[0].getBoundingClientRect().bottom - 1,
        ),
      ),
  );

  cy.contains('a', 'Open confirmation page').click();
  cy.contains('h1', 'Your answer is on chain').should('be.visible');
  cy.screenshot('transaction-page-in-block', { capture: 'viewport' });
  cy.get(tracker).should('not.exist');
  cy.then(() => {
    confirmations = 20;
  });
  cy.contains('h1', 'Your answer is settled', { timeout: 20_000 }).should(
    'be.visible',
  );
  cy.contains('a', 'View on Cardanoscan')
    .should('have.attr', 'href')
    .and('include', hash);
});

for (const width of [320, 375, 768, 1280])
  for (const theme of ['light', 'dark'])
    it(`shows only chain facts to a visitor and reflows at ${width} ${theme}`, () => {
      confirmations = 12;
      cy.viewport(width, 900);
      cy.visit(`/en/transactions/${hash}`);
      cy.get('html').invoke('attr', 'data-theme', theme);
      cy.contains('h1', 'This transaction is on chain').should('be.visible');
      cy.contains('12 of 20 confirmations').should('be.visible');
      cy.contains('What next').should('not.exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      motionSettled();
      cy.injectAxe();
      cy.checkA11y('main');
      cy.screenshot(`transaction-page-${width}-${theme}`);
    });

it('answers an unknown address with not found', () => {
  cy.request({
    url: '/en/transactions/not-a-hash',
    failOnStatusCode: false,
  }).then(({ status, body }) => {
    // The locale loading boundary can commit a 200 before not-found renders.
    if (status !== 404) expect(body).to.include('NEXT_HTTP_ERROR_FALLBACK;404');
  });
});
