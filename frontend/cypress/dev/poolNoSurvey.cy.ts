import { canonicalGovernanceActionId } from '../../src/lib/governanceActionId';

const action = `${'a'.repeat(64)}#0`;
const credential = 'pool1fixture';
const title = 'Improve governance accessibility';
const rationale = {
  url: 'https://example.test/rationale.json',
  hash: 'c'.repeat(64),
};
const fallback = { txHash: 'b'.repeat(64), index: 0, source: 'platform' };
const noMatch = 'No survey matches this action.';
const withoutAnswer = 'You can still vote. No survey answer will be included.';
const base = '**/voting-center/role-votes';

function visit(width: number, theme: string, changePlan = false) {
  let entries = [
    {
      action,
      choice: 'yes',
      rationale,
      includeSurvey: true,
      inBallot: false,
      removedReason: null,
    },
  ];
  let target: typeof fallback | null = null;
  cy.viewport(width, 900);
  cy.intercept('GET', '**/auth/session', { statusCode: 401 });
  cy.intercept('GET', '**/auth/governance/session', {
    role: 'spo',
    credential,
    expiresAt: '2027-01-01',
  });
  cy.intercept('GET', '**/auth/governance/roles', []);
  cy.intercept('GET', '**/voting-center/notifications', {
    items: [],
    unread: 0,
  });
  cy.intercept('GET', '**/gov-actions/**', { statusCode: 503, body: {} });
  cy.intercept('GET', '**/voting-center/actions/*/sentiment', {
    action,
    network: null,
    pool: null,
  }).as('sentiment');
  cy.intercept('GET', `${base}/queue`, {
    actions: [{ action, title, type: 'info', expiryEpoch: 614 }],
  });
  cy.intercept('GET', `${base}/actions/*/eligibility`, { eligible: true });
  cy.intercept('GET', `${base}/batches`, { batches: [] });
  cy.intercept('GET', `${base}/sponsorship`, {
    used: 0,
    limit: 10,
    available: true,
  });
  cy.intercept('GET', '**/voting-center/ballot?*', (req) =>
    req.reply({ entries }),
  );
  cy.intercept('PUT', '**/voting-center/ballot/*', (req) => {
    entries = [{ ...req.body, action, removedReason: null }];
    req.reply({ entries });
  }).as('save');
  cy.intercept('POST', `${base}/plan`, (req) =>
    req.reply({
      groups: [
        {
          size: 900,
          maxTxSize: 16384,
          overheadBytes: 300,
          voteBytes: [600],
          feeLovelace: '200000',
          votes: [
            {
              ...req.body.votes[0],
              survey: target,
              surveyStatus: target ? 'included' : 'unavailable',
            },
          ],
        },
      ],
    }),
  ).as('plan');
  cy.intercept('POST', `${base}/build`, (req) => {
    expect(req.body.votes).to.deep.equal([
      { action, choice: 'yes', rationale, includeSurvey: true, survey: target },
    ]);
    if (changePlan && !target) {
      target = fallback;
      req.reply(409, { code: 'vote_survey_changed' });
    } else {
      expect(target).to.deep.equal(changePlan ? fallback : null);
      req.reply(503, {}); // Exercise the build request without creating a transaction.
    }
  }).as('build');
  cy.visit(`/en/voting-center/actions/${canonicalGovernanceActionId(action)}`, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
}

function openBallot() {
  cy.contains('button', 'Add to ballot').click();
  cy.wait('@save');
  cy.wait('@plan');
  cy.get('.ballot-dock button').contains('Review').click();
  cy.get('[role=dialog]').should('be.visible');
}

for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`${width}px ${theme}: explains no match and can build a vote with rationale but without a survey`, () => {
      visit(width, theme);
      cy.wait('@sentiment', { requestTimeout: 30000 });
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.contains(noMatch).should('be.visible');
      cy.contains(withoutAnswer).should('be.visible');
      cy.contains('Live tally').should('be.visible');
      cy.get('[data-action-sentiment]')
        .should('contain.text', 'No survey is ready for this action yet.')
        .and('not.contain.text', '%')
        .and('not.contain.text', 'Your pool’s delegators');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      openBallot();
      cy.get('[role=dialog]')
        .should('contain.text', withoutAnswer)
        .find('[data-ballot-transaction] [role=checkbox]')
        .should('not.exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.get('[role=dialog]').should('not.exist');
      cy.focused().should('match', '.ballot-dock button');
      cy.contains('.ballot-dock button', 'Review').click();
      cy.contains('[role=dialog] button', 'Sign your votes').click();
      cy.wait('@build');
    });
  }
}

it('requires a fresh plan after a conflict and honors an eligible fallback', () => {
  visit(1280, 'light', true);
  cy.wait('@sentiment', { requestTimeout: 30000 });
  openBallot();
  cy.contains('[role=dialog] button', 'Sign your votes').click();
  cy.wait('@build');
  cy.contains('[role=dialog] button', 'Sign your votes').should('not.exist');
  cy.contains('[role=dialog] button', 'Review ballot').click();
  cy.wait('@plan');
  cy.get('[role=dialog]')
    .should('contain.text', fallback.txHash)
    .and('not.contain.text', withoutAnswer)
    .find('[data-ballot-transaction] [role=checkbox]')
    .should('exist');
  cy.contains('[role=dialog] button', 'Sign your votes').click();
  cy.wait('@build');
});
