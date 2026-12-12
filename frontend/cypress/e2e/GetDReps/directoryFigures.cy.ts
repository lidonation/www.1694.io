import outlook from '../../fixtures/governance-outlook.json';

const backend = () => Cypress.expose('backendUrl') as string;
const observedAt = '2026-12-12T02:25:00Z';
const metrics = {
  ...outlook,
  totalLiveStakeAsOf: observedAt,
  totalLiveStakeAlwaysAbstainSnapshot: { lovelace: '0', epoch: 593 },
  totalRegisteredStakeAddresses: 1318402,
  votingPowerConcentration: { top10: 31, top25: 48, top50: 63, top100: 78 },
  drepTurnout: {
    percentage: 64,
    actionCount: 9,
    windowEpochs: 6,
    denominator: 'epoch_snapshot',
    voteCount: 3120,
    storedPowerVoteCount: 3120,
    missingPowerVoteCount: 0,
  },
};
// Scope to the live page, not Next.js's hidden streaming buffers.
const figures = '#content [data-directory-slot=governance-figures]';
const box = (name: string) =>
  cy
    .get(`${figures} [data-figure=${name}]`)
    .should(($figure) =>
      expect($figure[0].getBoundingClientRect().width).to.be.greaterThan(0),
    )
    .then(($figure) => $figure[0].getBoundingClientRect());

function open(width: number, path = '/en/dreps/list', theme = 'light') {
  cy.intercept('GET', `${backend()}/misc/metrics?scope=directory`, {
    ...metrics,
    updatedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  }).as('metrics');
  cy.viewport(width, 1000);
  cy.visit(path, {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.wait('@metrics');
  cy.get(`${figures} [data-figure=active]`)
    .contains('812')
    .should('be.visible');
}
function fitsItsBox() {
  cy.get(`${figures} *`).each(($node) => {
    const node = $node[0];
    if (
      node.getAttribute('aria-hidden') !== 'true' &&
      !node.closest('[aria-hidden=true]') &&
      getComputedStyle(node).position !== 'absolute' &&
      node.clientWidth
    )
      expect(node.scrollWidth, node.tagName).to.be.at.most(
        node.clientWidth + 1,
      );
  });
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    ),
  );
}

describe('Directory governance figures', () => {
  for (const theme of ['light', 'dark']) {
    it(`folds to two figures on a phone and opens the rest in place in ${theme}`, () => {
      open(375, '/en/dreps/list', theme);
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.get(`${figures} [data-figure=voting]`)
        .contains('₳ 9.8B')
        .should('be.visible');
      cy.get(`${figures} [data-voting-breakdown]`).should('not.be.visible');
      for (const name of [
        'concentration',
        'addresses',
        'turnout',
        'live-stake',
      ])
        cy.get(`${figures} [data-figure=${name}]`).should('not.be.visible');
      cy.get(figures).screenshot(`directory-figures-375-${theme}-folded`);
      cy.location('search').then((search) => {
        cy.get(figures)
          .contains('button', 'Show all figures')
          .should('have.attr', 'aria-expanded', 'false')
          .click();
        cy.get(figures)
          .contains('button', 'Show fewer figures')
          .should('have.attr', 'aria-expanded', 'true')
          .and('have.focus');
        cy.location('search').should('eq', search);
      });
      cy.get(`${figures} [data-voting-breakdown]`)
        .contains('Always no confidence · 2%')
        .should('be.visible');
      cy.get(`${figures} [data-figure=concentration]`)
        .contains('31%')
        .should('be.visible');
      cy.get(`${figures} [data-figure=addresses]`)
        .should('contain.text', 'Addresses delegating to DReps')
        .contains('1,318,402')
        .should('be.visible');
      cy.get(`${figures} [data-figure=turnout]`)
        .contains('64%')
        .should('be.visible');
      cy.get(`${figures} [data-figure=live-stake]`).should('be.visible');
      cy.get(figures).should('not.contain.text', 'Registered stake addresses');
      cy.get(`${figures} [data-figure=live-stake]`).within(() => {
        cy.contains('₳ 0').should('be.visible');
        cy.contains(
          'Includes “Always Abstain” from the epoch 593 snapshot.',
        ).should('be.visible');
        cy.get('time').should('have.attr', 'datetime', observedAt);
      });
      fitsItsBox();
      cy.get(figures).screenshot(`directory-figures-375-${theme}-open`);
      cy.get(figures).contains('button', 'Show fewer figures').click();
      cy.get(`${figures} [data-figure=turnout]`).should('not.be.visible');
    });

    it(`lays the figures in two columns at 768px in ${theme}`, () => {
      open(768, '/en/dreps/list', theme);
      cy.get(figures)
        .contains('button', 'Show all figures')
        .should('not.be.visible');
      cy.get(`${figures} [data-figure=turnout]`)
        .contains('64%')
        .should('be.visible');
      cy.get(`${figures} [data-figure=live-stake]`).should('be.visible');
      box('active').then((active) => {
        box('voting').then((voting) => {
          expect(Math.abs(voting.left - active.left)).to.be.lessThan(2);
          expect(voting.top).to.be.at.least(active.bottom - 1);
        });
        box('concentration').then((concentration) => {
          expect(concentration.left).to.be.greaterThan(active.right);
          expect(Math.abs(concentration.top - active.top)).to.be.lessThan(2);
          for (const name of ['addresses', 'turnout'])
            box(name).then((rect) => {
              expect(Math.abs(rect.left - concentration.left)).to.be.lessThan(
                2,
              );
              expect(rect.top).to.be.at.least(concentration.bottom - 1);
            });
        });
      });
      fitsItsBox();
      cy.get(figures).screenshot(`directory-figures-768-${theme}`);
    });

    it(`lays the figures in three columns at 1280px in ${theme}`, () => {
      open(1280, '/en/dreps/list', theme);
      cy.get(figures)
        .contains('button', 'Show all figures')
        .should('not.be.visible');
      box('active').then((active) => {
        box('voting').then((voting) => {
          expect(voting.left).to.be.greaterThan(active.right);
          expect(Math.abs(voting.top - active.top)).to.be.lessThan(2);
          box('concentration').then((concentration) => {
            expect(concentration.left).to.be.greaterThan(voting.right);
            expect(Math.abs(concentration.top - active.top)).to.be.lessThan(2);
          });
        });
        box('addresses').then((addresses) => {
          expect(Math.abs(addresses.left - active.left)).to.be.lessThan(2);
          expect(addresses.top).to.be.at.least(active.bottom - 1);
          box('turnout').then((turnout) => {
            expect(Math.abs(turnout.left - active.left)).to.be.lessThan(2);
            expect(turnout.top).to.be.at.least(addresses.bottom - 1);
          });
        });
      });
      fitsItsBox();
      cy.get(figures).screenshot(`directory-figures-1280-${theme}`);
    });
  }

  for (const locale of ['de', 'ja']) {
    for (const width of [375, 768, 1280, 1536]) {
      it(`wraps ${locale} labels at ${width}px without overflow`, () => {
        open(width, `/${locale}/dreps/list`);
        if (width < 768)
          cy.get(`${figures} button[aria-expanded=false]`).click();
        cy.get(`${figures} [data-figure=turnout]`).should('be.visible');
        fitsItsBox();
        cy.get(figures).screenshot(`directory-figures-${width}-${locale}`);
      });
    }
  }

  it('keeps every label and shows dashes when the metrics request fails', () => {
    cy.intercept('GET', `${backend()}/misc/metrics?scope=directory`, {
      statusCode: 500,
    }).as('metrics');
    cy.viewport(1280, 1000);
    cy.visit('/en/dreps/list');
    cy.get(figures)
      .contains('[data-figure=addresses]', '—', { timeout: 30000 })
      .should('be.visible');
    for (const label of [
      'Active / registered DReps',
      'Voting power',
      'Voting power concentration',
      'Addresses delegating to DReps',
      'DRep turnout',
    ])
      cy.get(figures).contains(label).should('be.visible');
    cy.get(figures)
      .invoke('text')
      .should('not.match', /\d\s*%|₳\s*\d/);
    cy.get(figures).screenshot('directory-figures-1280-failed');
  });
});
