const credential = 'drep1xu9ss9zxl3guwlzeylap26hvxjtvy3c0728teu2fyvwvcjurzp4';
const hash = (n: number) => n.toString(16).padStart(64, '0');
const actions = Array.from({ length: 8 }, (_, i) => ({
  action: `${hash(i + 1)}#0`,
  title: `Fixture action ${i + 1}`,
  type: 'treasury-withdrawal',
  submittedAt: null,
  expiryEpoch: 640 + i,
  closesAt: null,
  signals: { count: 0, yes: 0, no: 0, abstain: 0, lead: null, tooClose: false },
  vote: null,
  status: { kind: 'open' },
}));
const choiceKey = (action: string) =>
  `1694.votingCenter.choice.v1:${credential}:${action}`;

describe('DRep batch voting', () => {
  it('keeps the first five confirmed when transaction two is declined and retries only the final three', () => {
    const first = hash(99);
    const second = hash(100);
    let walletRequests = 0;
    cy.intercept('GET', '**/auth/governance/session', {
      role: 'drep',
      credential,
    });
    cy.intercept('GET', '**/voting-center/queue', {
      drep: {
        id: credential,
        name: 'Fixture DRep',
        delegators: 0,
        stakeLovelace: '0',
      },
      epoch: 640,
      actions,
    });
    cy.intercept('POST', '**/drep-batch/plan', ({ body, reply }) => {
      expect(
        body.votes.map((vote: { action: string }) => vote.action),
      ).to.deep.equal(actions.map(({ action }) => action));
      const votes = body.votes.map((vote: object, i: number) => ({
        ...vote,
        survey: { txHash: hash(500 + i), index: 0, source: 'linked' },
      }));
      reply({
        groups: [votes.slice(0, 5), votes.slice(5)].map((group, i) => ({
          votes: group,
          size: i === 0 ? 15902 : 9478,
          maxTxSize: 16384,
          feeLovelace: '290000',
        })),
      });
    });
    cy.intercept('POST', '**/drep-batch/build', (req) => {
      const { body, reply } = req;
      const isFirst = body.votes[0].action === actions[0].action;
      expect(
        body.votes.map((vote: { action: string }) => vote.action),
      ).to.deep.equal(
        (isFirst ? actions.slice(0, 5) : actions.slice(5)).map(
          ({ action }) => action,
        ),
      );
      req.alias = isFirst ? 'buildFirst' : 'buildLast';
      reply({
        mode: 'sponsored',
        txHash: isFirst ? first : second,
        unsignedTx: 'cafe',
        feeLovelace: '290000',
      });
    });
    cy.intercept('POST', '**/fees/submit', ({ body, reply }) => {
      reply({ txHash: body.txHash, state: 'submitted' });
    }).as('submit');
    for (const txHash of [first, second])
      cy.intercept('GET', `**/fees/${txHash}`, { txHash, state: 'confirmed' });
    cy.visit('/en/voting-center', {
      onBeforeLoad(win) {
        for (const { action } of actions)
          win.localStorage.setItem(choiceKey(action), '"yes"');
        Object.defineProperty(win, 'cardano', {
          configurable: true,
          value: {
            fixture: {
              name: 'Fixture',
              enable: async () => ({
                getNetworkId: async () => 0,
                cip95: {
                  getPubDRepKey: async () => '23'.repeat(32),
                  signData: () => undefined,
                },
                signTx: async () => {
                  walletRequests++;
                  if (walletRequests === 2) throw { code: 2 };
                  return 'cafe';
                },
              }),
            },
          },
        });
      },
    });
    cy.contains('button', 'Vote on several', { timeout: 15000 }).click();
    cy.contains('8 actions selected');
    cy.contains('button', 'Review transactions').click();
    cy.get('[data-batch-group="1"] li').should('have.length', 5);
    cy.get('[data-batch-group="2"] li').should('have.length', 3);
    cy.contains('button', /^Sign transaction 1$/).click();
    cy.wait('@submit').its('request.body.txHash').should('equal', first);
    cy.get('[data-batch-group="1"]').contains(/^Confirmed$/);
    cy.contains('button', /^Sign transaction 2$/).click();
    cy.get('[data-batch-group="2"]').contains('Declined — not sent');
    cy.get('[data-batch-group="1"]').contains(/^Confirmed$/);
    cy.window().then(({ localStorage }) => {
      actions
        .slice(0, 5)
        .forEach(
          ({ action }) =>
            expect(localStorage.getItem(choiceKey(action))).to.be.null,
        );
      actions
        .slice(5)
        .forEach(({ action }) =>
          expect(localStorage.getItem(choiceKey(action))).to.equal('"yes"'),
        );
    });
    cy.contains('button', /^Sign transaction 2 again$/).click();
    cy.wait('@submit').its('request.body.txHash').should('equal', second);
    cy.get('[data-batch-group="2"]').contains(/^Confirmed$/);
    cy.get('@buildFirst.all').should('have.length', 1);
    cy.get('@buildLast.all').should('have.length', 2);
    cy.get('@submit.all').should('have.length', 2);
  });
});
