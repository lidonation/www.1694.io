import 'cypress-axe';
import { canonicalGovernanceActionId } from '../../../src/lib/governanceActionId';
import {
  noSidewaysScroll,
  scan,
  stubVotingCenter,
  visitInTheme,
} from '../../support/votingCenter';

const ref = `${'a'.repeat(64)}#0`;
const credential = 'drep1yfixture';
const title = 'Improve governance accessibility';
const action = {
  action: ref,
  title,
  type: 'info',
  submittedAt: '2026-12-01T00:00:00Z',
  expiryEpoch: 613,
  // Still open, so the days left are on the page when it is scanned.
  closesAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  signals: {
    count: 0,
    yes: 0,
    no: 0,
    abstain: 0,
    lead: null,
    tooClose: false,
  },
  vote: null,
  status: { kind: 'open' },
};
type Entry = {
  action: string;
  choice: string;
  rationale: { url: string; hash: string } | null;
  includeSurvey: boolean;
  inBallot: boolean;
  removedReason: null;
};

for (const [width, theme] of [
  [375, 'dark'],
  [1280, 'light'],
] as const) {
  it(`${width}px ${theme}: a DRep chooses, reviews and keeps a vote, with every step scanned`, () => {
    let entries: Entry[] = [];
    cy.viewport(width, 900);
    stubVotingCenter({ role: 'drep', credential });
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

    cy.intercept('GET', '**/voting-center/actions/*/sentiment', {
      action: ref,
      network: null,
      pool: null,
    });
    // The rationale editor offers citations from the constitution.
    cy.intercept('GET', '**/constitution', {
      fixture: 'constitution/preview-matched.json',
    });
    cy.intercept('GET', '**/voting-center/ai/connections?*', {
      available: false,
      providers: [],
    });

    visitInTheme('/en/voting-center', theme);
    cy.contains('h1', 'Voting Center').should('be.visible');
    cy.get('table').contains(title).should('be.visible');
    cy.get('[role=radio]').should('not.exist');
    scan();
    cy.contains('button', 'Cast votes').click();
    // Without a connected DRep wallet the Voting Center defaults to offline signing.
    cy.contains('button', 'Sign with your browser wallet').click();

    cy.contains('.ballot-choice label', 'Yes').click();
    cy.contains('.ballot-choice button', 'Add to ballot').should('be.disabled');
    // Saving disables the button too; the reason shows the rationale rule did it.
    cy.contains(
      '.ballot-choice p',
      'A rationale is required for every vote.',
    ).should('be.visible');
    cy.get('.cast-time').should('contain.text', 'left');
    scan();
    cy.contains('button', 'Review ballot (0)').should('be.visible');

    cy.get('.cast-note').click();
    cy.get('[role=dialog]').should('be.visible').and('contain', title);
    cy.get('[role=dialog] textarea, [role=dialog] [contenteditable=true]')
      .first()
      .should('be.visible');
    scan('[role=dialog]');
    cy.get('[role=dialog] button').first().click();
    cy.get('[role=dialog]').should('not.exist');
    cy.get('.cast-note').should('be.focused');

    // The rationale is published elsewhere; a reload is a client with no memory of it.
    cy.then(() => {
      entries = entries.map((entry) => ({
        ...entry,
        rationale: { url: 'ipfs://fixture', hash: 'c'.repeat(64) },
      }));
    });
    cy.reload();
    cy.contains('button', 'Sign with your browser wallet').click();
    cy.contains('.ballot-choice button', 'Add to ballot').click();
    cy.get('.ballot-choice').should('contain.text', 'In your ballot');
    cy.contains('button', 'Review ballot (1)')
      .should('have.attr', 'aria-expanded', 'false')
      .click()
      .should('have.attr', 'aria-expanded', 'true');
    cy.contains('aside:visible', '900 of 16,384 bytes').should('exist');
    scan();
    noSidewaysScroll(width);

    cy.contains('h2 a', title).click();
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
    cy.get('.ballot-dock')
      .should('be.visible')
      .then(($dock) => {
        // The page leaves room for the fixed dock, so it never covers a control.
        cy.get('[data-ballot-page]').should(($page) =>
          expect(parseFloat($page.css('padding-bottom'))).to.be.at.least(
            $dock[0].getBoundingClientRect().height,
          ),
        );
      });
    scan();
    noSidewaysScroll(width);
    cy.contains('.ballot-dock button', 'Review').click();
    cy.get('[role=dialog]').should('be.visible').and('contain', 'Your ballot');
    scan('[role=dialog]');
    cy.get('[role=dialog] button').first().click();
    cy.contains('.ballot-dock button', 'Review').should('be.focused');
  });
}
