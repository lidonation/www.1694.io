import { governanceActionRef } from '../../src/lib/governanceActionId';
import fixture from '../fixtures/governance-action-route.json';

it('reviews a DRep-only ballot inline and keeps the vote footer pinned while reading', () => {
  const { record } = fixture;
  const action = governanceActionRef(record.id)!;
  const title = 'A long governance proposal';
  const credential = 'drep1xu9ss9zxl3guwlzeylap26hvxjtvy3c0728teu2fyvwvcjurzp4';
  const row = { action, title, type: 'info', expiryEpoch: 614 };
  cy.viewport(1500, 900);
  cy.intercept('GET', '**/auth/session', { statusCode: 401 });
  cy.intercept('GET', '**/auth/governance/session', {
    role: 'drep',
    credential,
  });
  cy.intercept('GET', '**/auth/governance/roles', []);
  cy.intercept('GET', '**/misc/epochs/first', {
    number: 1,
    start_time: 1666656000,
    end_time: 1666742400,
  });
  cy.intercept('GET', '**/voting-center/notifications', {
    items: [],
    unread: 0,
  });
  cy.intercept('GET', '**/voting-center/role-votes/queue', { actions: [row] });
  cy.intercept('GET', '**/voting-center/queue', {
    drep: {
      id: credential,
      name: 'Fixture DRep',
      delegators: 0,
      stakeLovelace: '0',
    },
    epoch: 613,
    actions: [],
  });
  cy.intercept('GET', '**/voting-center/role-votes/sponsorship', {
    available: true,
    used: 0,
    limit: 10,
  });
  cy.intercept('GET', '**/voting-center/ballot?*', {
    entries: [
      {
        action,
        choice: 'yes',
        rationale: null,
        includeSurvey: true,
        inBallot: true,
        removedReason: null,
      },
    ],
  });
  cy.intercept('POST', '**/voting-center/role-votes/plan', ({ body, reply }) =>
    reply({
      groups: [
        {
          size: 900,
          maxTxSize: 16384,
          overheadBytes: 300,
          voteBytes: [600],
          feeLovelace: '200000',
          votes: body.votes,
        },
      ],
    }),
  );
  cy.intercept('GET', `**/governance-actions/${record.id}`, {
    ...record,
    anchor: {
      ...record.anchor,
      state: 'match',
      abstract: 'Long verified proposal text.\n\n'.repeat(100),
    },
  });
  cy.visit('/en/voting-center/vote');
  cy.contains('button', 'Review ballot (1)', { timeout: 20000 })
    .should('have.attr', 'aria-expanded', 'false')
    .click();
  cy.contains('h2', 'Transaction builder').should('be.visible');
  cy.contains('button', 'Review and sign').should('be.enabled');
  cy.contains('button', 'Review ballot (1)').click();
  cy.contains('h2', 'Transaction builder').should('not.be.visible');
  cy.contains('button', 'What it asks for').then(($button) => {
    if ($button.attr('aria-expanded') === 'false') cy.wrap($button).click();
  });
  cy.contains('Long verified proposal text.').should('exist');
  cy.scrollTo(0, 400);
  cy.get('.cast-card footer').should(($footer) => {
    const footer = $footer[0];
    const win = footer.ownerDocument.defaultView!;
    expect(win.getComputedStyle(footer).position).to.equal('sticky');
    expect(footer.getBoundingClientRect().bottom).to.be.closeTo(
      win.innerHeight,
      2,
    );
    expect(
      footer.closest('article')!.getBoundingClientRect().bottom,
    ).to.be.greaterThan(win.innerHeight + 200);
  });
  cy.get('.cast-card footer')
    .contains('button', 'Remove from ballot')
    .should('be.visible');
});
