import outlook from '../../fixtures/governance-outlook.json';

const backend = () => Cypress.expose('backendUrl') as string;
const metrics = (extra = {}) => ({
  ...outlook,
  updatedAt: new Date(Date.now() - 60_000).toISOString(),
  ...extra,
});
function stub(extra = {}) {
  cy.intercept(
    'GET',
    `${backend()}/misc/metrics?scope=home`,
    metrics(extra),
  ).as('outlook');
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
  it('opens the site-wide search overlay, preserving the locale', () => {
    stub();
    cy.visit('/de');
    cy.get('.home-opening [data-testid=global-search-trigger]').click();
    cy.get('[data-testid=global-search-overlay]')
      .should('be.visible')
      .find('[role=combobox]')
      .should('have.focus');
    cy.location('pathname').should('eq', '/de');
  });
  for (const width of [375, 768, 1280, 1536]) {
    for (const theme of ['light', 'dark']) {
      it(`reflows without overflow at ${width}px in ${theme}`, () => {
        stub();
        cy.viewport(width, 1000);
        cy.visit('/en', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.wait('@outlook');
        cy.get('html').should('have.attr', 'data-theme', theme);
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
        cy.get('.home-opening [data-testid=global-search-trigger]').then(
          ($trigger) =>
            expect($trigger[0].getBoundingClientRect().width).to.be.at.most(
              560,
            ),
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
      `${backend()}/misc/metrics?scope=home`,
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
    cy.intercept('GET', `${backend()}/misc/metrics?scope=home`, {
      statusCode: 500,
    }).as('failed');
    cy.visit('/en');
    cy.contains('We could not load the governance outlook', {
      timeout: 15000,
    }).should('be.visible');
    cy.get('.home-opening [data-testid=global-search-trigger]').should(
      'be.enabled',
    );
    cy.contains('.home-opening button', 'Try again', { timeout: 15000 }).should(
      'be.enabled',
    );
    stub();
    cy.contains('.home-opening button', 'Try again').click();
    cy.wait('@outlook');
    cy.contains('812 / 1,204').should('be.visible');
  });
});
