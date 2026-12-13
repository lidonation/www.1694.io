import 'cypress-axe';
import { canonicalGovernanceActionId } from '../../src/lib/governanceActionId';

const action = `${'a'.repeat(64)}#0`;
const credential = 'pool1fixture';
const title =
  'Improve governance accessibility with a deliberately long proposal title';
const survey = { txHash: 'b'.repeat(64), index: 0, source: 'platform' };
for (const width of [375, 768, 1280, 1536]) {
  for (const theme of ['light', 'dark']) {
    it(`${width}px ${theme}: role ballot persists, reviews actual bytes and restores sheet focus`, () => {
      let entries = [
        {
          action,
          choice: 'yes',
          rationale: null,
          includeSurvey: true,
          inBallot: true,
          removedReason: null,
        },
      ];
      cy.viewport(width, 900);
      cy.intercept('GET', '**/auth/session', { statusCode: 401 });
      cy.intercept('POST', '**/auth/logout', {});
      cy.intercept('GET', '**/auth/governance/session', {
        role: 'spo',
        credential,
        expiresAt: '2027-01-01',
      });
      cy.intercept('GET', '**/auth/governance/roles', []);
      cy.intercept('GET', '**/misc/epochs/first', {
        number: 1,
        start_time: 1666656000,
        end_time: 1666742400,
      });
      cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
        epoch: 613,
        decentralisation_param: 0,
      });
      cy.intercept('GET', '**/voting-center/notifications', {
        items: [],
        unread: 0,
      });
      cy.intercept('GET', '**/voting-center/actions/*/sentiment', {
        action,
        network: null,
        pool: null,
      });
      cy.intercept('GET', '**/gov-actions/**', { statusCode: 503, body: {} });
      cy.intercept('GET', '**/voting-center/role-votes/batches', {
        batches: [],
      });
      cy.intercept('GET', '**/voting-center/role-votes/queue/read', {
        totalLive: 2,
        pool: {
          name: 'Kijani Pool',
          ticker: 'KIJA',
          delegators: 1204,
          stakeLovelace: '31700000000000',
        },
        actions: [
          {
            action,
            title,
            type: 'info_action',
            expiryEpoch: 614,
            closesAt: null,
            vote: null,
            signals: {
              count: 133,
              counts: { yes: 91, no: 42, abstain: 0 },
              measuredAmong: 892,
              tooClose: false,
            },
          },
        ],
      });
      cy.intercept('GET', '**/voting-center/role-votes/queue', {
        actions: [{ action, title, type: 'info', expiryEpoch: 614 }],
      });
      cy.intercept('GET', '**/voting-center/role-votes/actions/*/eligibility', {
        eligible: true,
      });
      cy.intercept('GET', '**/voting-center/ballot?*', (req) => {
        expect(req.query.role).eq('spo');
        expect(req.query.credential).eq(credential);
        req.reply({ entries });
      });
      cy.intercept('PUT', '**/voting-center/ballot/*', (req) => {
        entries = [{ action, ...req.body, removedReason: null }];
        req.reply({ entries });
      }).as('save');
      cy.intercept('POST', '**/voting-center/ballot/*/remove?*', (req) => {
        expect(req.body).to.deep.equal({
          choice: entries[0].choice,
          rationale: entries[0].rationale,
          includeSurvey: entries[0].includeSurvey,
          inBallot: true,
        });
        entries = [{ ...entries[0], inBallot: false }];
        req.reply({ entries });
      }).as('remove');
      cy.intercept('POST', '**/voting-center/role-votes/plan', (req) =>
        req.reply({
          groups: [
            {
              size: 900,
              maxTxSize: 16384,
              overheadBytes: 300,
              voteBytes: [600],
              feeLovelace: '200000',
              votes: req.body.votes.map((vote: { includeSurvey: boolean }) => ({
                ...vote,
                survey: vote.includeSurvey ? survey : null,
                surveyStatus: vote.includeSurvey ? 'included' : 'opted_out',
              })),
            },
          ],
        }),
      ).as('plan');
      cy.visit('/en/voting-center', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.contains('Kijani Pool [KIJA]').should('be.visible');
      cy.get('table').contains('133 of 892 signalled').should('be.visible');
      cy.contains('See all live actions')
        .should('have.attr', 'href')
        .and('include', 'status=voting');
      cy.screenshot(`pool-read-${width}-${theme}`);
      cy.contains('button', 'Vote and sign').click();
      cy.wait('@plan');
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.contains('h1', 'Voting Center').should('be.visible');
      if (width >= 1280) {
        cy.get('.ballot-column')
          .should('be.visible')
          .invoke('outerWidth')
          .should('eq', 432);
        cy.get('.ballot-dock').should('not.be.visible');
      } else {
        cy.get('.ballot-dock').should('be.visible');
        cy.get('.ballot-dock button').contains('Review').click();
        cy.get('[role=dialog]').should('be.visible');
      }
      cy.contains(':visible', '900 of 16,384 bytes').should('exist');
      cy.get('[data-ballot-transaction] strong:visible').each(($choice) => {
        expect($choice[0].getBoundingClientRect().height).to.be.at.most(
          parseFloat(getComputedStyle($choice[0]).lineHeight) + 1,
        );
      });

      cy.get(width >= 1280 ? '.ballot-column' : '[role=dialog]')
        .find('[data-ballot-transaction] [role=checkbox]:visible')
        .click();
      cy.wait('@save');
      cy.wait('@plan');
      cy.contains(
        ':visible',
        'Survey answer not included by your choice.',
      ).should('exist');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      if (width >= 1280) cy.scrollTo('top');
      cy.screenshot(`role-ballot-${width}-${theme}`, { capture: 'viewport' });
      if (width < 1280) {
        cy.get('[role=dialog] button').first().click();
        cy.get('.ballot-dock button').should('be.focused');
      }
      cy.contains('a:visible', title).click();
      cy.location('pathname', { timeout: 60000 }).should(
        'include',
        canonicalGovernanceActionId(action),
      );
      cy.get('.ballot-dock').should('be.visible');
      cy.reload();
      cy.get('.ballot-dock button').contains('Review').click();
      cy.get('[role=dialog]').should(
        'contain.text',
        'Survey answer not included by your choice.',
      );
      cy.injectAxe();
      cy.checkA11y('[role=dialog]', {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
      });
      cy.contains('[role=dialog] button', 'Remove from ballot').click();
      cy.wait('@remove');
      cy.get('[role=dialog]').should('contain.text', 'No votes yet');
    });
  }
}

it('reopens server-held signing progress in a fresh browser without submitting', () => {
  const batchId = 'c0d95cd4-493b-4cdf-ac35-8acafcf2713d';
  const base = '**/voting-center/role-votes';
  cy.intercept('GET', '**/auth/session', { statusCode: 401 });
  cy.intercept('POST', '**/auth/logout', {});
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
  cy.intercept('GET', `${base}/queue`, { actions: [] });
  cy.intercept('GET', '**/voting-center/ballot?*', { entries: [] });
  cy.intercept('GET', `${base}/batches`, {
    batches: [{ batchId, transactionCount: 1 }],
  });
  cy.intercept('GET', `${base}/batches/${batchId}`, {
    batchId,
    transactions: [
      {
        txHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        feeLovelace: '200000',
        votes: [{ action, choice: 'yes' }],
        state: 'ready',
        file: {
          name: 'vote.json',
          envelope: { type: 'Tx', description: '', cborHex: '00' },
        },
        commands: { sign: 'sign', txid: 'txid', witness: 'witness' },
      },
    ],
  }).as('readResumedBatch');
  cy.intercept('POST', `${base}/**`, () => {
    throw new Error('Reopening a batch must not issue any voting POST');
  });
  cy.visit('/en/voting-center', {
    onBeforeLoad: (win) => win.localStorage.clear(),
  });
  cy.contains('button', 'Vote and sign').click();
  cy.contains('button', 'Resume batch 1 (1 transaction)').click();
  cy.wait('@readResumedBatch');
  cy.contains('Continue signing where you left off.').should('be.visible');
  cy.contains('1 of 1 transaction signed').should('be.visible');
});
