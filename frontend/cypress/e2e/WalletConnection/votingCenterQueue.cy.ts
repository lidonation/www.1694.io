import queue from '../../fixtures/voting-center-queue.json';

const backend = () => Cypress.expose('backendUrl') as string;
const id =
  'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsqvjf0de';
const review = {
  ...queue.actions[0],
  survey: {
    txHash: '5f1c'.padEnd(64, '0'),
    index: 0,
    source: 'platform',
    // Long enough that the reading column scrolls well past the vote card.
    title: 'Signal on this action. '.repeat(60).trim(),
    endEpoch: 613,
  },
  treasury: {
    withdrawalLovelace: '1240000000000',
    treasuryLovelace: '1520000000000000',
    treasuryEpoch: 612,
  },
};

function signedIn(role: 'drep' | 'delegator' | null) {
  cy.intercept(
    'GET',
    `${backend()}/auth/governance/session`,
    role
      ? {
          body: {
            role,
            credential:
              role === 'drep' ? 'drep1yfixture' : 'stake_test1fixture',
            expiresAt: '2099-01-01T00:00:00Z',
          },
        }
      : { statusCode: 401, body: { code: 'governance_sign_in_required' } },
  );
  cy.intercept('GET', `${backend()}/voting-center/queue`, queue).as('queue');
  cy.intercept('GET', `${backend()}/voting-center/actions/*/review`, review).as(
    'review',
  );
  cy.intercept('GET', `${backend()}/governance-actions/*`, { statusCode: 503 });
}

it('refuses a delegator session at a DRep-only address and sends it to the Voting Center', () => {
  signedIn('delegator');
  cy.visit(`/en/voting-center/actions/${id}`);
  cy.contains('h1', 'This wallet is not a registered DRep');
  cy.contains(
    'a',
    'To signal on actions as a delegator, go to the Voting Center.',
  ).should('have.attr', 'href', '/en/voting-center');
  cy.get('@review.all').should('have.length', 0);
});

it('shows a DRep session the queue closing soonest first and opens an action', () => {
  signedIn('drep');
  cy.viewport(1280, 900);
  cy.visit('/en/voting-center');
  cy.contains('h1', 'Voting Center');
  cy.contains('Kijani Governance · 412 delegators');
  cy.get('table tbody tr').then((rows) => {
    expect(
      [...rows].map((row) => row.querySelector('a')?.textContent),
    ).to.deep.equal(queue.actions.map((action) => action.title));
  });
  cy.get('table tbody tr')
    .eq(1)
    .should('contain', 'Too close to call')
    .and('contain', 'Not started');
  cy.get('table tbody tr')
    .eq(2)
    .should('contain', 'Changed')
    .and('contain', 'You voted No. Your delegators now lean Yes.');
  cy.contains('table a', queue.actions[0].title).click();
  cy.location('pathname').should('equal', `/en/voting-center/actions/${id}`);
  cy.contains('h1', queue.actions[0].title);
  cy.contains('Published by 1694.io');
});

it('keeps Your vote in view from 1024 px and offers Go to your vote below that', () => {
  signedIn('drep');
  cy.viewport(1024, 640);
  cy.visit(`/en/voting-center/actions/${id}`);
  cy.contains('h2', 'Your vote');
  cy.contains('button', 'Go to your vote').should('not.be.visible');
  cy.get('[data-vote-card]').should('have.css', 'position', 'sticky');
  // Scroll until the end of the reading column meets the bottom of the window.
  cy.window().then((win) => {
    const section = win.document.querySelector(
      'section[aria-labelledby="the-action-heading"]',
    )!;
    const card = win.document.querySelector('[data-vote-card]')!;
    const end = section.getBoundingClientRect().bottom + win.scrollY;
    const start = card.getBoundingClientRect().top + win.scrollY;
    // Far enough that a card that did not stick would have left the window.
    expect(end - win.innerHeight, 'scrolled past the card').to.be.greaterThan(
      start,
    );
    win.scrollTo(0, end - win.innerHeight);
  });
  cy.get('[data-vote-card]').should(([card]) => {
    const { top, bottom } = card.getBoundingClientRect();
    expect(top).to.be.at.least(0);
    expect(bottom).to.be.at.most(Cypress.config('viewportHeight') + 1);
  });
  cy.viewport(375, 812);
  cy.scrollTo('top');
  cy.get('[data-vote-card]').should('have.css', 'position', 'static');
  cy.contains('button', 'Go to your vote').click();
  cy.focused().should('have.text', 'Your vote');
});

it('reopens a mobile rationale and retries IPFS publishing without a vote', () => {
  signedIn('drep');
  cy.viewport(375, 640);
  const previewCid = `bafy${'a'.repeat(55)}`;
  const path = `/en/voting-center/actions/${id}`;
  const text = '**Yes**, because the benefits are clear.';
  let first = true;
  cy.intercept(
    'POST',
    `${backend()}/voting-center/actions/*/rationale`,
    (request) => {
      expect(JSON.parse(request.body.metadataText).body.comment).to.equal(text);
      request.reply(
        first ? { statusCode: 502 } : { body: { url: `ipfs://${previewCid}` } },
      );
      first = false;
    },
  ).as('publish');
  cy.visit(path);
  cy.contains('a', 'Add rationale').click();
  cy.location('pathname').should('equal', `${path}/rationale`);
  cy.get('textarea').type(text);
  cy.contains('Draft saved on this device.');
  cy.reload();
  cy.get('textarea').should('have.value', text);
  cy.get('form button[type=submit]').click();
  cy.focused().should('have.text', 'Review rationale');
  cy.contains('A rationale is public and cannot be withdrawn');
  cy.get('@publish.all').should('have.length', 0);
  cy.contains('button', 'Publish to IPFS').click();
  cy.wait('@publish');
  cy.contains('Could not publish the file.');
  cy.contains('button', 'Publish to IPFS').click();
  cy.wait('@publish');
  cy.contains('h1', 'Rationale published to IPFS');
  cy.contains('No vote was sent.');
  cy.contains('a', 'Back to the action').click();
  cy.contains('Rationale published and ready to attach to a vote.');
});
