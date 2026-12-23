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
type Entry = {
  action: string;
  choice: 'yes';
  rationale: null;
  includeSurvey: boolean;
  inBallot: boolean;
  removedReason: null;
};

/** The guided batch dialog asks one decision at a time before the transactions. */
function walkBatch(from: 'ballot' | 'fee' = 'ballot') {
  cy.get('[role=dialog]').within(() => {
    if (from === 'ballot') cy.contains('button', /^Continue$/).click();
    cy.contains('button', /^1694\.io pays the fee$/).click();
    cy.contains('button', /^No donation$/).click();
    cy.contains('button', /^Fixture$/).click();
  });
}

/** The transaction builder sits in the ballot section, which starts collapsed. */
function openReview() {
  cy.contains('button', 'Review ballot', { timeout: 15000 }).click();
  cy.contains('button', 'Review and sign', { timeout: 15000 })
    .should('be.enabled')
    .click();
}

describe('DRep batch voting', () => {
  it('follows the first five votes when transaction two is declined and retries only the final three', () => {
    const first = hash(99);
    const second = hash(100);
    let walletRequests = 0;
    let entries: Entry[] = actions.map(({ action }) => ({
      action,
      choice: 'yes',
      rationale: null,
      includeSurvey: true,
      inBallot: true,
      removedReason: null,
    }));
    cy.intercept('GET', '**/voting-center/ballot*', (req) =>
      req.reply({ entries }),
    );
    cy.intercept('POST', '**/voting-center/ballot/*/remove*', (req) => {
      const action = decodeURIComponent(
        new URL(req.url).pathname.split('/').at(-2)!,
      );
      entries = entries.map((entry) =>
        entry.action === action ? { ...entry, inBallot: false } : entry,
      );
      req.reply({ entries });
    }).as('remove');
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
    function groups(body: { votes: object[] }) {
      const votes = body.votes.map((vote, i) => ({
        ...vote,
        survey: { txHash: hash(500 + i), index: 0, source: 'linked' },
      }));
      return (
        votes.length > 5 ? [votes.slice(0, 5), votes.slice(5)] : [votes]
      ).map((group) => ({
        votes: group,
        size: group.length === 5 ? 15902 : 9478,
        overheadBytes: 102,
        voteBytes: group.map(() => (group.length === 5 ? 3160 : 3125)),
        maxTxSize: 16384,
        feeLovelace: '290000',
      }));
    }
    cy.intercept('POST', '**/drep-batch/plan', ({ body, reply }) =>
      reply({ groups: groups(body) }),
    );
    cy.intercept('POST', '**/drep-batch/build-ballot', ({ body, reply }) => {
      const count = body.votes.length;
      expect(
        body.votes.map((vote: { action: string }) => vote.action),
      ).to.deep.equal(actions.map(({ action }) => action).slice(8 - count));
      reply({
        remaining: 7,
        groups: groups(body).map((group, index) => ({
          ...group,
          draft: {
            mode: 'sponsored',
            txHash: count === 8 && index === 0 ? first : second,
            unsignedTx: 'cafe',
            feeLovelace: group.feeLovelace,
          },
        })),
      });
    }).as('build');
    cy.intercept('POST', '**/fees/submit', ({ body, reply }) => {
      expect(walletRequests).to.equal(body.txHash === first ? 2 : 3);
      reply({ txHash: body.txHash, state: 'submitted' });
    }).as('submit');
    for (const txHash of [first, second])
      cy.intercept('GET', `**/fees/${txHash}`, {
        txHash,
        state: 'confirmed',
        block: { hash: hash(900), height: 110020 },
      });
    cy.intercept('GET', '**/misc/tx/*/status', {
      state: 'on_chain',
      block: { hash: hash(900), height: 110020, time: 1_798_000_000 },
      confirmations: 1,
    });
    cy.viewport(1280, 900);
    cy.visit('/en/voting-center', {
      onBeforeLoad(win) {
        Object.defineProperty(win, 'cardano', {
          configurable: true,
          value: {
            fixture: {
              name: 'Fixture',
              enable: async () => ({
                getNetworkId: async () => 0,
                getChangeAddress: async () => 'addr_test',
                getUtxos: async () => [],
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
    cy.contains('button', 'Cast votes').click();
    // Without a connected DRep wallet the Voting Center defaults to offline signing.
    cy.contains('button', 'Sign with your browser wallet').click();
    openReview();
    walkBatch();
    cy.screenshot('batch-voting-setup');
    cy.contains('button', 'Review transactions').click();
    cy.get('[data-batch-group="1"] li').should('have.length', 5);
    cy.get('[data-batch-group="2"] li').should('have.length', 3);
    cy.contains('Your wallet will ask for 2 approvals');
    cy.screenshot('batch-voting-review');
    cy.contains('button', /^Sign all transactions$/).click();
    cy.wait('@submit').its('request.body.txHash').should('equal', first);
    cy.location('pathname').should('equal', `/en/transactions/${first}`);
    cy.contains('h1', 'Some votes were not recorded').should('be.visible');
    cy.contains('Transaction 2 did not reach the chain').should('be.visible');
    cy.screenshot('batch-voting-partial-success');
    cy.get('@remove.all').should('have.length', 5);
    cy.then(() =>
      expect(entries.map(({ inBallot }) => inBallot)).to.deep.equal([
        false,
        false,
        false,
        false,
        false,
        true,
        true,
        true,
      ]),
    );
    cy.contains('a', 'Back to your ballot').click();
    cy.contains('button', 'Sign with your browser wallet').click();
    openReview();
    walkBatch();
    cy.contains('button', 'Review transactions').click();
    cy.get('[data-batch-group="1"] li', { timeout: 15000 }).should(
      'have.length',
      3,
    );
    cy.contains('button', /^Sign all transactions$/).click();
    cy.wait('@submit').its('request.body.txHash').should('equal', second);
    cy.location('pathname').should('equal', `/en/transactions/${second}`);
    cy.contains('h1', 'Your 3 votes are on chain').should('be.visible');
    cy.contains('Block 110,020').should('be.visible');
    cy.get('@build.all').should('have.length', 2);
    cy.get('@submit.all').should('have.length', 2);
    cy.get('@remove.all').should('have.length', 8);
    cy.reload();
    cy.contains('h1', 'Your 3 votes are on chain').should('be.visible');
    cy.get('@submit.all').should('have.length', 2);
  });
});
