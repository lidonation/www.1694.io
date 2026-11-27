const backend = () => Cypress.expose('backendUrl') as string;
const metrics = (extra = {}) => ({
  totalRegisteredDReps: 1204,
  totalActiveDReps: 812,
  totalLiveStake: 0,
  totalVotingPower: 99,
  totalGovernanceActions: 999,
  totalRegisteredStakeAddresses: 1,
  totalProposals: 63,
  liveProposals: 7,
  votingPower: {
    delegatedToDReps: 5210000000,
    alwaysAbstain: 4380000000,
    alwaysNoConfidence: 212460000,
    total: 9802460000,
  },
  treasury: { withdrawn: 312400000, balance: 1680000000, epoch: 594 },
  epoch: 594,
  chainEpoch: 594,
  updatedAt: new Date().toISOString(),
  ...extra,
});
function stub(extra = {}) {
  cy.intercept('GET', `${backend()}/misc/metrics`, metrics(extra)).as(
    'outlook',
  );
}
function motion(value: string) {
  cy.wrap(
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-reduced-motion', value }] },
    }),
  );
}
afterEach(() => motion('no-preference'));

describe('Home opening and Governance Outlook', () => {
  it('submits the DRep query using Enter, preserving the locale', () => {
    stub();
    cy.visit('/de');
    cy.get('input[name=s]').type('ada{enter}');
    cy.location('pathname').should('eq', '/de/dreps/list');
    cy.location('search').should('eq', '?s=ada');
    cy.get('[data-test-id=drep-search-input]').should('have.value', 'ada');
  });
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`reflows without overflow at ${width}px in ${theme}`, () => {
        stub();
        cy.viewport(width, 1000);
        cy.visit('/en', {
          onBeforeLoad(win) {
            win.localStorage.setItem('1694-theme', theme);
          },
        });
        cy.wait('@outlook');
        cy.document().then((doc) => {
          doc.documentElement.dataset.theme = theme;
        });
        cy.contains('812 / 1,204').should('be.visible');
        cy.get('h1').should('be.visible');
        cy.get('.home-opening')
          .should('have.length', 1)
          .screenshot(`home-opening-${width}-${theme}`);
        cy.get('.home-opening').then(($opening) => {
          const element = $opening[0];
          expect(element.scrollWidth).to.be.at.most(element.clientWidth);
          const sections = element.querySelectorAll('section');
          const first = sections[0].getBoundingClientRect();
          const panel = sections[1].getBoundingClientRect();
          if (width < 1024) expect(panel.top).to.be.greaterThan(first.bottom);
          else expect(Math.abs(panel.top - first.top)).to.be.lessThan(2);
        });
        cy.get('input[name=s]').then(($input) =>
          expect($input[0].getBoundingClientRect().width).to.be.at.most(460),
        );
        cy.get('.home-opening section > p')
          .first()
          .then(($p) =>
            expect($p[0].getBoundingClientRect().width).to.be.at.most(620),
          );
      });
    }
  }
  for (const locale of ['de', 'ja']) {
    it(`wraps long ${locale} labels at 375px`, () => {
      stub();
      cy.viewport(375, 1000);
      cy.visit(`/${locale}`);
      cy.wait('@outlook');
      cy.get('.home-opening *').each(($node) => {
        const node = $node[0];
        if (
          node.getAttribute('aria-hidden') !== 'true' &&
          node.clientWidth &&
          getComputedStyle(node).position !== 'absolute'
        )
          expect(node.scrollWidth, node.tagName).to.be.at.most(
            node.clientWidth + 1,
          );
      });
    });
  }
  it('stops its two-cycle pulse, does not shift, and never restarts after refreshing stale data', () => {
    motion('no-preference');
    stub();
    cy.visit('/en');
    cy.wait('@outlook');
    let bounds: DOMRect;
    cy.get('[data-live=true]').then(($live) => {
      bounds = $live[0].getBoundingClientRect();
    });
    cy.get('.home-live-number').should(($number) =>
      expect(
        $number[0].getAnimations().some((a) => a.playState === 'running'),
      ).to.eq(true),
    );
    cy.wait(1000);
    cy.get('[data-live=true]').then(($live) => {
      const during = $live[0].getBoundingClientRect();
      expect(during.x).to.eq(bounds.x);
      expect(during.y).to.eq(bounds.y);
      expect(during.width).to.eq(bounds.width);
    });
    cy.wait(3400);
    cy.get('.home-live-number').should(($number) =>
      expect(
        $number[0].getAnimations().some((a) => a.playState === 'running'),
      ).to.eq(false),
    );
    cy.get('[data-live=true]').then(($live) => {
      const next = $live[0].getBoundingClientRect();
      expect(next.x).to.eq(bounds.x);
      expect(next.y).to.eq(bounds.y);
      expect(next.width).to.eq(bounds.width);
    });
    // A stale snapshot offers a refetch without remounting the panel.
    cy.intercept(
      'GET',
      `${backend()}/misc/metrics`,
      metrics({ epoch: 592 }),
    ).as('stale');
    cy.visit('/en');
    cy.wait('@stale');
    cy.wait(4400);
    cy.contains('button', 'Check again').should('be.visible');
    stub();
    cy.contains('button', 'Check again').click();
    cy.wait('@outlook');
    cy.get('[data-live=true]').should('be.visible');
    cy.get('.home-live-number').should(($number) =>
      expect(
        $number[0].getAnimations().some((a) => a.playState === 'running'),
      ).to.eq(false),
    );
  });
  it('keeps the dot and colour but no animation under reduced motion', () => {
    motion('reduce');
    stub();
    cy.visit('/en');
    cy.wait('@outlook');
    cy.get('[data-live=true] .home-live-dot').should(
      'have.css',
      'visibility',
      'visible',
    );
    cy.get('.home-live-number').should(($number) =>
      expect($number[0].getAnimations()).to.have.length(0),
    );
    cy.get('.home-live-dot').should(($dot) =>
      expect(getComputedStyle($dot[0], '::after').animationName).to.eq('none'),
    );
  });
  it('retries an error while the search remains usable', () => {
    cy.intercept('GET', `${backend()}/misc/metrics`, { statusCode: 500 }).as(
      'failed',
    );
    cy.visit('/en');
    cy.contains('We could not load the governance outlook', {
      timeout: 15000,
    }).should('be.visible');
    cy.get('input[name=s]').should('be.enabled');
    stub();
    cy.contains('button', 'Try again').click();
    cy.wait('@outlook');
    cy.contains('812 / 1,204').should('be.visible');
  });
});
