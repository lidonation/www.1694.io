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
  cy.intercept('GET', `${backend()}/governance-actions?*`, {
    data: [],
    totalItems: 0,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: 0,
    updatedAt: null,
    epoch: null,
    chainEpoch: null,
    stale: false,
  });
  cy.intercept('GET', `${backend()}/translation-volunteers/metrics`, {
    state: 'unavailable',
  });
  cy.intercept('GET', `${backend()}/footer/platform-wallet/*`, {
    statusCode: 503,
  });
  cy.intercept('GET', `${backend()}/footer/community-feedback/metrics`, {
    state: 'unavailable',
  });
  cy.intercept('GET', `${backend()}/voting-center/role-votes/queue`, {
    actions: queue.actions,
  }).as('roleBallot');
  cy.intercept('GET', `${backend()}/voting-center/role-votes/sponsorship`, {
    used: 0,
    limit: 1,
    available: true,
  });
  cy.intercept('GET', `${backend()}/voting-center/ballot?*`, { entries: [] });
  cy.intercept('GET', `${backend()}/voting-center/actions/*/review`, review).as(
    'review',
  );
  cy.intercept('GET', `${backend()}/governance-actions/*`, { statusCode: 503 });
  cy.intercept('GET', `${backend()}/voting-center/actions/*/sentiment`, {
    action: review.action,
    network: null,
    pool: null,
  });
}

const liveAction = {
  id,
  txHash: '0'.repeat(64),
  certIndex: 0,
  title: 'A live governance action',
  type: 'info',
  status: 'voting',
  statusEpoch: null,
  statusDate: null,
  expirationEpoch: 640,
  expirationDate: null,
  submissionEpoch: null,
  submissionDate: null,
  withdrawalTotalLovelace: null,
  group: null,
  cycle: null,
  isMandate: null,
};

for (const [width, height] of [
  [1280, 900],
  [375, 812],
]) {
  for (const result of ['populated', 'empty', 'error'] as const) {
    it(`keeps the footer below the first viewport during a ${result} read at ${width}px`, () => {
      signedIn(null);
      cy.viewport(width, height);
      let release!: () => void;
      const responseGate = new Cypress.Promise<void>((resolve) => {
        release = resolve;
      });
      const data =
        result === 'populated'
          ? Array.from({ length: 10 }, (_, index) => ({
              ...liveAction,
              id: index === 0 ? id : `${id}-${index}`,
            }))
          : [];
      cy.intercept('GET', `${backend()}/governance-actions?*`, (request) =>
        responseGate.then(() => {
          request.reply(
            result === 'error'
              ? { statusCode: 503 }
              : {
                  body: {
                    data,
                    totalItems: data.length,
                    currentPage: 1,
                    itemsPerPage: 10,
                    totalPages: data.length ? 1 : 0,
                    updatedAt: null,
                    epoch: null,
                    chainEpoch: null,
                    stale: false,
                  },
                },
          );
        }),
      ).as('liveActions');
      cy.visit('/en/voting-center');
      cy.contains('h1', 'Voting Center');
      cy.contains('[role=status]', 'Loading the live actions…');
      cy.get('footer').then(([footer]) => {
        expect(
          footer.getBoundingClientRect().top,
          'pending footer',
        ).to.be.at.least(height);
      });
      cy.then(() => release());
      cy.wait('@liveActions');
      if (result === 'populated') {
        cy.contains('table a', liveAction.title).should(
          'have.attr',
          'href',
          `/en/cardano-governance-actions/${id}`,
        );
        cy.get('table tbody tr').should('have.length', 10);
      } else if (result === 'empty') {
        cy.contains('No live actions').should('be.visible');
      } else {
        cy.contains('[role=alert]', 'We could not load the live actions');
        cy.contains('button', 'Try again').should('be.enabled');
      }
      cy.get('footer').should(([footer]) => {
        expect(
          footer.getBoundingClientRect().top,
          'settled footer',
        ).to.be.at.least(height);
      });
    });
  }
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
  cy.contains('table a', queue.actions[0].title).should(
    'have.attr',
    'href',
    `/en/cardano-governance-actions/${id}`,
  );
  cy.contains('button', 'Cast votes').click();
  cy.wait('@roleBallot');
  cy.get('[role=combobox]').should(
    'have.length.at.least',
    queue.actions.length,
  );
  cy.contains('button', 'Sign with your browser wallet').click();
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

function stubConstitution() {
  cy.intercept('GET', `${backend()}/constitution`, {
    network: 'preview',
    ledgerStatus: 'unmatched',
    inForceVersionId: null,
    ledgerConstitution: {
      anchor: {
        url: 'https://example.test/constitution',
        hash: 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
      },
      guardrailsScriptHash: null,
    },
    versions: [],
  }).as('constitution');
}

it('reopens a mobile rationale and retries IPFS publishing without a vote', () => {
  signedIn('drep');
  stubConstitution();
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
  cy.get('textarea[name=rationale]').type(text);
  cy.contains('Draft saved on this device.');
  cy.reload();
  cy.get('textarea[name=rationale]').should('have.value', text);
  cy.contains('button[type=submit]', 'Review').click();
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

it('keeps checklist marks on this device and reviews the opted-in text on mobile', () => {
  signedIn('drep');
  stubConstitution();
  cy.viewport(375, 640);
  cy.visit(`/en/voting-center/actions/${id}/rationale`);
  cy.wait('@constitution');
  cy.contains('h2', 'Check the action against the Constitution');
  cy.contains('li', 'The action links its document by URL and hash').within(
    () => {
      cy.contains('button', /^Yes$/).focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.contains('button', /^Yes$/).should(
        'have.attr',
        'aria-pressed',
        'true',
      );
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.contains('button', /^Yes$/).should(
        'have.attr',
        'aria-pressed',
        'false',
      );
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.get('textarea').type('Checked locally.');
    },
  );
  cy.reload();
  cy.contains('1 of 10 marked · 1 yes · 0 no · 0 not sure');
  cy.contains('li', 'The action links its document by URL and hash')
    .find('textarea')
    .should('have.value', 'Checked locally.');
  cy.document().then(({ documentElement }) => {
    expect(documentElement.scrollWidth).to.be.at.most(
      documentElement.clientWidth,
    );
  });
  cy.get('textarea[name=rationale]').type('My vote rationale.');
  cy.contains('label', 'Add the checklist to my rationale')
    .find('[role=checkbox]')
    .focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.focused().should('have.attr', 'aria-checked', 'true');
  cy.contains('button[type=submit]', 'Review rationale').click();
  cy.focused().should('have.text', 'Review rationale');
  cy.contains('Constitutionality checklist: my own reading');
  cy.contains('li', 'My comment: Checked locally.');
});
