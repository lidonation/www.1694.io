import 'cypress-axe';
import { canonicalGovernanceActionId } from '../../src/lib/governanceActionId';
const ref = `${'a'.repeat(64)}#0`;
const credential = 'drep1yfixture';
const signals = {
  count: 0,
  yes: 0,
  no: 0,
  abstain: 0,
  lead: null,
  tooClose: false,
};
const action = {
  action: ref,
  title: 'Improve governance accessibility',
  type: 'info',
  submittedAt: '2026-12-01T00:00:00Z',
  expiryEpoch: 613,
  closesAt: '2026-12-20T00:00:00Z',
  signals,
  vote: null,
  status: { kind: 'open' },
};
type Entry = {
  action: string;
  choice: string;
  rationale: null;
  includeSurvey: boolean;
  inBallot: boolean;
  removedReason: null;
};
for (const width of [375, 1024, 1280]) {
  for (const theme of ['light', 'dark']) {
    it(`${width}px ${theme}: queue choice survives review, reload and a fresh client; dock never covers the last control`, () => {
      let entries: Entry[] = [];
      cy.viewport(width, 900);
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
      cy.intercept('POST', '**/auth/logout', {});
      cy.intercept('GET', '**/auth/governance/session', {
        role: 'drep',
        credential,
      });
      cy.intercept('GET', '**/auth/session', { statusCode: 401, body: {} });
      cy.intercept('GET', '**/voting-center/queue', {
        drep: {
          id: credential,
          name: 'Kijani Governance',
          delegators: 412,
          stakeLovelace: '18400000000000',
        },
        epoch: 613,
        actions: [action],
      });
      cy.intercept('GET', '**/voting-center/ballot*', (req) =>
        req.reply({ entries }),
      );
      cy.intercept('PUT', '**/voting-center/ballot/*', (req) => {
        entries = [{ action: ref, ...req.body, removedReason: null }];
        req.reply({ entries });
      });
      cy.intercept('POST', '**/voting-center/drep-batch/plan', (req) =>
        req.reply({
          groups: [
            {
              size: 900,
              maxTxSize: 16384,
              overheadBytes: 300,
              voteBytes: [600],
              feeLovelace: '200000',
              votes: req.body.votes.map((vote: object) => ({
                ...vote,
                survey: null,
              })),
            },
          ],
        }),
      );
      cy.intercept('GET', '**/voting-center/actions/*/review', {
        ...action,
        survey: null,
        treasury: null,
      });
      cy.intercept('GET', '**/gov-actions/**', { statusCode: 503, body: {} });
      cy.visit('/en/voting-center', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.contains('h1', 'Voting Center').should('be.visible');
      cy.get('[role=radio]').should('not.exist');
      cy.contains('button', 'Cast votes').click();
      // Without a connected DRep wallet the Voting Center defaults to offline signing.
      cy.contains('button', 'Sign with your browser wallet').click();
      cy.get('[role=radio][aria-checked=false]:visible').first().click();
      cy.get('.ballot-choice:visible').should('contain.text', 'In your ballot');
      if (width === 1280) {
        cy.get('.ballot-column')
          .should('be.visible')
          .invoke('outerWidth')
          .should('eq', 432);
        cy.get('.ballot-dock').should('not.be.visible');
        cy.get('.ballot-column').should('contain.text', '1 vote');
        cy.screenshot(`ballot-${width}-${theme}-queue`, {
          capture: 'viewport',
        });
      } else {
        cy.get('.ballot-dock').should('be.visible');
        cy.get('.ballot-dock button').contains('Review').click();
        cy.get('[role=dialog]')
          .should('be.visible')
          .and('contain', 'Your ballot');
        if (width === 1024)
          cy.get('[role=dialog]').invoke('outerWidth').should('eq', 480);
        cy.screenshot(`ballot-${width}-${theme}-sheet`, {
          capture: 'viewport',
        });
        cy.get('[role=dialog] button').first().click();
        cy.get('.ballot-dock button').contains('Review').should('be.focused');
      }
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.contains('button', 'Sign out / switch wallet')
        .scrollIntoView()
        .then(($button) => {
          if (width < 1280)
            cy.get('.ballot-dock').then(($dock) =>
              expect($button[0].getBoundingClientRect().bottom).to.be.at.most(
                $dock[0].getBoundingClientRect().top,
              ),
            );
        });
      cy.contains('a:visible', 'Improve governance accessibility').click();
      cy.location('pathname', { timeout: 60000 }).should(
        'include',
        `/actions/${canonicalGovernanceActionId(ref)}`,
      );
      cy.get('[role=radio][aria-checked=true]').should('exist');
      cy.reload();
      cy.get('[role=radio][aria-checked=true]').should('exist');
      cy.window().then(
        (win) =>
          expect(
            win.localStorage.getItem(
              `1694.votingCenter.choice.v1:${credential}:${ref}`,
            ),
          ).to.be.null,
      );
      cy.injectAxe();
      cy.checkA11y('[data-vote-card]', {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
      });
      cy.get('[data-vote-card]').scrollIntoView();
      cy.screenshot(`ballot-${width}-${theme}-review`, { capture: 'viewport' });
    });
  }
}
