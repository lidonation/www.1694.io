/// <reference types="cypress" />
import 'cypress-axe';
const eligible = {
  canComment: true,
  canRespond: true,
  canChange: false,
  canWithdraw: false,
  reason: null,
  reasonText: null,
  drepId: 'drep1server_authoritative_identity',
  drepName: 'Server DRep',
  votingPowerAda: '42.123456',
  response: null,
  network: 'preview',
  publishedTo: 'GovTool',
  pollId: '2',
  signing: {
    stakeKey: 'server-stake',
    drepId: 'drep1server_authoritative_identity',
  },
};
let currentTheme = 'light';
function visit(answer: object | (() => object) = eligible) {
  cy.intercept('GET', '**/actions-proposals/20/eligibility', (req) =>
    req.reply(typeof answer === 'function' ? answer() : answer),
  ).as('eligibility');
  cy.visit('/en/cardano-governance-proposals/20', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme: currentTheme }),
      );
    },
  });
  cy.wait('@eligibility');
}
function review() {
  cy.contains('button', 'Review response').should('be.disabled');
  cy.contains('label', 'Yes: include it in the next Cardano budget').click();
  cy.contains('button', 'Review response').click();
  cy.get('[role=dialog]').should('have.attr', 'aria-labelledby');
  cy.get('[role=dialog] h2').should('have.text', 'Publish your poll response');
}
for (const theme of ['light', 'dark']) {
  describe(`Poll response · ${theme}`, () => {
    beforeEach(() => {
      currentTheme = theme;
      cy.intercept('GET', '**/actions-proposals/20/comments', {
        data: [],
        meta: { pagination: { total: 0 } },
      });
      cy.intercept('GET', '**/actions-proposals/freshness?*', { stale: false });
      cy.intercept('GET', '**/metrics/catalyst-proposals/*', {
        proposals: 4,
        funded_proposals: 2,
        completed_proposals: 1,
      });

      cy.intercept('GET', '**/actions-proposals/20/poll/tally', {
        statusCode: 404,
        body: {},
      });
    });
    it('chooses, reviews, publishes only once and replaces the response card', () => {
      let writes = 0;
      let published = false;
      cy.intercept('POST', '**/actions-proposals/20/poll/votes', (req) => {
        writes++;
        expect(req.body).to.deep.equal({
          data: { bd_poll_id: '2', vote_result: true },
        });
        req.reply({ data: { id: '10' } });
        published = true;
      }).as('publish');
      visit(() =>
        published
          ? {
              ...eligible,
              canRespond: false,
              response: { id: '10', vote_result: true },
              reason: 'already_responded',
            }
          : eligible,
      );
      review();
      cy.then(() => expect(writes).to.equal(0));
      cy.get('[role=dialog]').should('contain', '42.123456');
      cy.contains('button', 'Publish response').click();
      cy.wait('@publish');
      cy.get('[role=dialog] h2').should('have.text', 'Response published');
      cy.then(() => expect(writes).to.equal(1));
      cy.contains('button', 'Close').click();
      cy.contains('h2', 'Your response').should('be.visible');
      cy.get('[role=radio]').should('not.exist');
    });
    it('traps and restores focus; modal and card pass axe', () => {
      visit();
      cy.injectAxe();
      cy.checkA11y('[data-slot=response]');
      review();
      cy.get('[role=dialog] h2').should('be.focused');
      cy.checkA11y('[role=dialog]');
      cy.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
      cy.get('[role=dialog]').should('not.exist');
      cy.contains('button', 'Review response').should('be.focused');
    });
    it('renders the server refusal without an unusable action', () => {
      visit({
        ...eligible,
        canRespond: false,
        drepId: null,
        reason: 'not_a_drep',
        reasonText: 'Server says this is a holder. You can still comment.',
      });
      cy.contains(
        'Server says this is a holder. You can still comment.',
      ).should('be.visible');
      cy.contains('button', 'Review response').should('not.exist');
    });

    it('changes, withdraws with cancellation, then responds afresh; rereads the server tally', () => {
      let response: { id: string; vote_result: boolean } | null = {
        id: '10',
        vote_result: true,
      };
      let tallyReads = 0;
      cy.intercept('GET', '**/actions-proposals/20/poll/tally', (req) => {
        tallyReads++;
        req.reply({ statusCode: 404, body: {} });
      }).as('tally');
      cy.intercept('PUT', '**/actions-proposals/20/poll/votes', (req) => {
        expect(req.body).to.deep.equal({ data: { vote_result: false } });
        response = { id: '10', vote_result: false };
        req.reply({ data: { id: '10' } });
      }).as('change');
      cy.intercept('DELETE', '**/actions-proposals/20/poll/votes', (req) => {
        expect(req.body || '').to.equal('');
        response = null;
        req.reply({ data: { id: '10' } });
      }).as('withdraw');
      cy.intercept('POST', '**/actions-proposals/20/poll/votes', (req) => {
        expect(req.body).to.deep.equal({
          data: { bd_poll_id: '2', vote_result: true },
        });
        response = { id: '11', vote_result: true };
        req.reply({ data: { id: '11' } });
      }).as('republish');
      visit(() => ({
        ...eligible,
        canRespond: !response,
        canChange: !!response,
        canWithdraw: !!response,
        reason: response ? 'already_responded' : null,
        response,
      }));
      cy.contains('button', 'Change my response').click();
      cy.contains('button', 'Review change').should('be.disabled');
      cy.contains('label', 'No: do not include it').click();
      cy.contains('button', 'Review change').click();
      cy.get('[role=dialog]').should('contain', 'Replaces');
      cy.contains('button', 'Publish change').click();
      cy.wait('@change');
      cy.get('[role=dialog]').should(
        'contain',
        'You now respond No. It replaced your earlier response, Yes.',
      );
      cy.contains('button', 'Close').click();
      cy.contains('You responded No').should('be.visible');
      cy.contains('button', 'Withdraw my response').click();
      cy.contains('button', 'Keep my response').click();
      cy.contains('button', 'Withdraw my response')
        .should('be.focused')
        .click();
      cy.contains('button', 'Withdraw response').click();
      cy.wait('@withdraw');
      cy.get('[role=dialog]').should(
        'contain',
        'You have no response on this poll.',
      );
      cy.contains('button', 'Close').click();
      cy.contains('You responded No').should('not.exist');
      review();
      cy.contains('button', 'Publish response').click();
      cy.wait('@republish');
      cy.get('[role=dialog] h2').should('have.text', 'Response published');
      cy.then(() => expect(tallyReads).to.be.greaterThan(2));
    });
    it('withdraw confirmation reflows, keeps identity visible and restores focus on Escape at 375px', () => {
      cy.viewport(375, 812);
      visit({
        ...eligible,
        canRespond: false,
        canChange: true,
        canWithdraw: true,
        reason: 'already_responded',
        response: { id: '10', vote_result: true },
      });
      cy.contains('button', 'Withdraw my response').click();
      cy.injectAxe();
      cy.checkA11y('[role=dialog]');
      cy.get('[role=dialog]')
        .should('contain', 'signed message, not a transaction')
        .and('contain', 'Server DRep');
      cy.get('[role=dialog]').then((dialog) =>
        expect(dialog[0].scrollWidth).to.be.at.most(dialog[0].clientWidth),
      );
      cy.screenshot(`poll-response-${theme}-375-withdraw`, {
        capture: 'viewport',
      });
      cy.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
      cy.get('[role=dialog]').should('not.exist');
      cy.contains('button', 'Withdraw my response').should('be.focused');
    });
    it('reflows without sideways scrolling at 375px', () => {
      cy.viewport(375, 812);
      visit();
      review();
      cy.get('[role=dialog]').should('be.visible');
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(375),
      );
      cy.get('[role=dialog]').then((dialog) =>
        expect(dialog[0].scrollWidth).to.be.at.most(dialog[0].clientWidth),
      );
      cy.screenshot(`poll-response-${theme}-375-review`, {
        capture: 'viewport',
      });
    });
  });
}
