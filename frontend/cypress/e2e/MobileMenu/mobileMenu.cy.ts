const menu = '[role="dialog"][aria-modal="true"]';

function openMenu(locale = 'en') {
  cy.get('.header-mobile-trigger button[aria-haspopup="dialog"]')
    .should('have.length', 1)
    .should('be.visible')
    .click();
  cy.get(menu).should('have.length', 1).and('be.visible');
  cy.get(`${menu} nav a[href="/${locale}"]`).should('be.visible');
}

const destinations = [
  '',
  '/dreps/list',
  '/cardano-governance-proposals',
  '/cardano-governance-actions',
  '/analytics',
  '/cardano-governance-pulse',
  '/dreps',
  '/learn/cip-1694',
  '/learn/cardano-governance-constitution',
  '/cardano-mbos-groups',
  '/cardano-treasury-funded-entities',
];

describe('mobile menu #258', () => {
  beforeEach(() => {
    cy.intercept('GET', 'https://raw.githubusercontent.com/**', '# CIP-1694');
    cy.intercept('GET', 'https://api.github.com/**', []);
    cy.intercept('GET', '**/funding-groups', {
      fixture: 'funding-groups.json',
    });
    cy.intercept(
      { method: 'GET', pathname: '/actions-proposals' },
      {
        fixture: 'cycle-proposal-list.json',
      },
    );
    cy.intercept('GET', '**/actions-proposals/freshness?*', {
      stale: false,
    });
    cy.intercept('GET', '**/analytics/treasury*', {
      fixture: 'treasury-analytics.json',
    });
  });

  for (const width of [375, 768]) {
    it(`all canonical rows navigate and dismiss at ${width}px`, () => {
      cy.viewport(width, 850);
      for (const path of destinations) {
        cy.visit('/en');
        openMenu();
        if (
          path.includes('cardano-governance-proposals') ||
          path.includes('cardano-governance-actions')
        ) {
          cy.get(menu).contains('button', 'Proposals').click();
        }
        cy.get(`${menu} nav a[href="/en${path}"]`).scrollIntoView().click();
        cy.location('pathname', { timeout: 10000 }).should('eq', `/en${path}`);
        cy.get(menu).should('not.exist');
      }
    });
  }

  for (const theme of ['light', 'dark']) {
    for (const width of [375, 768]) {
      it(`German fits and secondary links stay distinct in ${theme} at ${width}px`, () => {
        cy.viewport(width, 850);
        cy.visit('/de', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.document().then((doc) => doc.fonts.ready);
        openMenu('de');
        cy.get('.mobile-menu-scroll').should(($scroll) => {
          expect($scroll[0].scrollWidth).to.be.at.most($scroll[0].clientWidth);
          expect($scroll[0].scrollHeight).to.be.greaterThan(
            $scroll[0].clientHeight,
          );
        });
        cy.get('.mobile-menu-row:visible').each(($row) => {
          const row = $row[0];
          const style = getComputedStyle(row);
          expect(row.scrollWidth).to.be.at.most(row.clientWidth);
          expect(row.getBoundingClientRect().height).to.be.at.least(44);
          expect(row.getBoundingClientRect().height).to.be.lessThan(
            parseFloat(style.lineHeight) * 3 + 20,
          );
        });
        cy.get('.mobile-menu-secondary')
          .first()
          .should(($row) => {
            const primary = $row[0].closest('nav')!.querySelector('a')!;
            expect(getComputedStyle($row[0]).fontSize).not.to.equal(
              getComputedStyle(primary).fontSize,
            );
            expect($row[0].getBoundingClientRect().top).to.be.greaterThan(
              primary.getBoundingClientRect().bottom,
            );
          });
        cy.get(
          `${menu} a[href*="/dreps/notes"], ${menu} a[href$="/proposals"]`,
        ).should('not.exist');
        cy.get(`${menu} a[href="https://cardano.org"]`)
          .scrollIntoView()
          .should('be.visible');
      });
    }
  }

  it('Escape and Close return focus, resize releases the modal at desktop', () => {
    cy.viewport(375, 850);
    cy.visit('/en');
    openMenu();
    cy.get(menu).type('{esc}');
    cy.get(menu).should('not.exist');
    cy.get('.header-mobile-trigger button').should('be.focused');
    openMenu();
    cy.get('.mobile-menu-topbar button').click();
    cy.get('.header-mobile-trigger button').should('be.focused');
    openMenu();
    cy.viewport(1024, 850);
    cy.get(menu).should('not.exist');
    cy.get('.header-navigation').should('be.visible');
  });

  it('native Tab stays inside the dialog and wheel scrolling cannot move the page', () => {
    cy.viewport(375, 850);
    cy.visit('/en');
    openMenu();
    for (let i = 0; i < 25; i++) {
      cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().should(($el) =>
        expect($el.closest('.mobile-menu-dialog')).to.have.length(1),
      );
    }
    cy.window().its('scrollY').as('pageScroll');
    cy.get('.mobile-menu-scroll').scrollTo('bottom');
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchMouseEvent',
        params: { type: 'mouseWheel', x: 200, y: 800, deltaX: 0, deltaY: 1500 },
      }),
    );
    cy.get('@pageScroll').then((before) =>
      cy.window().its('scrollY').should('eq', before),
    );
  });

  it('theme selection persists and language switching preserves query and fragment', () => {
    cy.viewport(375, 850);
    cy.visit('/en?from=mobile#content');
    openMenu();
    cy.get(menu).find('[role="combobox"]').eq(1).scrollIntoView().click();
    cy.contains('[role="option"]', 'Dark').click();
    cy.get('html').should('have.attr', 'data-theme', 'dark');
    cy.get(menu).find('[role="combobox"]').first().click();
    cy.contains('[role="option"]', 'Deutsch').click();
    cy.location('pathname').should('eq', '/de');
    cy.location('search').should('eq', '?from=mobile');
    cy.location('hash').should('eq', '#content');
    cy.get(menu).should('not.exist');
    cy.reload();
    cy.get('html').should('have.attr', 'data-theme', 'dark');
  });
});
