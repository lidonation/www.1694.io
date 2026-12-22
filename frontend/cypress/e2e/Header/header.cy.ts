import { locales } from '../../../src/constants/locales';

function assertLayout(width: number) {
  cy.get('header').should(($header) => {
    expect($header[0].getBoundingClientRect().height).to.equal(72);
    const logo = $header[0]
      .querySelector('.header-logo')!
      .getBoundingClientRect();
    const nav = $header[0].querySelector('nav')!.getBoundingClientRect();
    const actions = $header[0]
      .querySelector('.header-actions')!
      .getBoundingClientRect();
    expect(logo.right).to.be.lessThan(actions.left);
    if (width >= 1024) {
      expect(nav.left).to.be.at.least(logo.right);
      expect(nav.right).to.be.at.most(actions.left);
      expect(
        Math.abs((nav.left + nav.right) / 2 - (logo.right + actions.left) / 2),
      ).to.be.lessThan(1);
    }
  });
  cy.get('header nav').should(width >= 1024 ? 'be.visible' : 'not.be.visible');
  cy.get('.header-mobile-trigger').should(
    width < 1024 ? 'be.visible' : 'not.be.visible',
  );
  cy.get('.header-preference').should(
    width >= 768 ? 'be.visible' : 'not.be.visible',
  );
  cy.get(
    '[data-testid=header-search-button], [data-testid=header-wallet-button], [data-testid=header-notifications-button], .header-mobile-trigger button',
  )
    .filter(':visible')
    .should('have.length', width >= 1024 ? 3 : 4);
  cy.get('.header-actions > :first-child').should(
    'have.attr',
    'data-testid',
    'header-search-button',
  );
  cy.get('header button[aria-label^="Theme:"]').should('not.exist');
}

describe('release 2 header', () => {
  beforeEach(() => {
    cy.intercept('GET', 'https://raw.githubusercontent.com/**', '# CIP-1694');
    cy.intercept('GET', 'https://api.github.com/**', []);
  });
  for (const locale of locales.variants) {
    for (const width of [1024, 1280]) {
      it(`fits ${locale} at ${width}px without overlapping`, () => {
        cy.viewport(width, 900);
        cy.visit(`/${locale}`);
        cy.document().then((doc) => doc.fonts.ready);
        assertLayout(width);
      });
    }
  }
  for (const locale of locales.variants) {
    for (const width of [375, 479, 480]) {
      it(`${locale} fits the header without page overflow at ${width}px`, () => {
        cy.viewport(width, 900);
        cy.visit(`/${locale}`);
        cy.get('header[data-header-hydrated=true]').should('exist');
        cy.document().then((doc) => doc.fonts.ready);
        cy.get('.header-logo-badge').should(
          width < 480 ? 'not.be.visible' : 'be.visible',
        );
        cy.get('.header-mobile-trigger button').should(($menu) =>
          expect($menu[0].getBoundingClientRect().right).to.be.at.most(
            $menu[0].ownerDocument.documentElement.clientWidth,
          ),
        );
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(
            doc.documentElement.clientWidth,
          ),
        );
      });
    }
  }
  for (const theme of ['light', 'dark']) {
    for (const width of [375, 768, 1536]) {
      it(`shows the right controls in ${theme} at ${width}px`, () => {
        cy.viewport(width, 900);
        cy.visit('/en', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        assertLayout(width);
        if (width === 1536) {
          cy.document().then((doc) => {
            doc.documentElement.style.overflowY = 'hidden';
          });
          cy.get('.header-logo').then(($logo) =>
            expect($logo[0].getBoundingClientRect().left).to.equal(48),
          );
          cy.get('.header-actions').then(($actions) =>
            expect($actions[0].getBoundingClientRect().right).to.equal(1488),
          );
        }
        cy.screenshot(`header-${width}-${theme}`, { capture: 'viewport' });
      });
    }
    it(`keeps menus anchored and keyboard accessible in ${theme}`, () => {
      cy.viewport(1536, 900);
      cy.visit('/en', {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.get('header[data-header-hydrated=true]').should('exist');
      for (const label of ['Proposals', 'Explore']) {
        cy.contains('header nav button', label).should('be.visible').focus();
        cy.focused().should('contain.text', label);
        cy.press(Cypress.Keyboard.Keys.DOWN);
        cy.contains('header nav button', label).should(
          'have.attr',
          'aria-expanded',
          'true',
        );
        cy.get('[data-slot="navigation-menu-content"][data-open]').should(
          ($panel) => {
            const doc = $panel[0].ownerDocument;
            const panel = $panel[0].getBoundingClientRect();
            if (label === 'Explore') {
              const header = doc
                .querySelector('[data-site-header]')!
                .getBoundingClientRect();
              expect(panel.left).to.equal(header.left);
              expect(panel.width).to.equal(header.width);
              expect(Math.abs(panel.top - header.bottom)).to.be.lessThan(1);
              return;
            }
            const trigger = Array.from(
              doc.querySelectorAll('header nav button'),
            ).find((b) => b.textContent === label)!;
            expect(panel.width).to.equal(220);
            expect(
              Math.abs(panel.left - trigger.getBoundingClientRect().left),
            ).to.be.lessThan(1);
          },
        );
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.contains('header nav button', label)
          .should('be.focused')
          .and('have.attr', 'aria-expanded', 'false');
      }
    });
  }
  for (const locale of locales.variants) {
    it(`Explore shows every link whole in ${locale} at 1024px`, () => {
      cy.viewport(1024, 768);
      cy.visit(`/${locale}`);
      cy.get('header[data-header-hydrated=true]').should('exist');
      cy.get('header nav button').last().click();
      cy.get('.explore-panel').should(($panel) => {
        expect($panel[0].scrollHeight).to.equal($panel[0].clientHeight);
        expect($panel[0].scrollWidth).to.equal($panel[0].clientWidth);
      });
    });
  }
  it('the phone menu fills the screen, keeps Connect wallet in reach and closes', () => {
    cy.viewport(375, 700);
    cy.visit('/en/learn/cip-1694');
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get('[data-mobile-menu-trigger]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.get('.mobile-menu-sheet').should(($sheet) => {
      const sheet = $sheet[0].getBoundingClientRect();
      expect(sheet.left).to.equal(0);
      expect(sheet.height).to.equal(700);
      expect(
        $sheet[0].querySelector('.mobile-menu-footer')!.getBoundingClientRect()
          .bottom,
      ).to.equal(700);
      for (const row of $sheet[0].querySelectorAll<HTMLElement>(
        'nav .mobile-menu-row',
      ))
        if (row.offsetHeight) expect(row.offsetHeight).to.be.at.least(56);
    });
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('.mobile-menu-sheet').should('not.exist');
    cy.get('[data-mobile-menu-trigger]').should('be.focused');
  });
  it('the phone menu dims the page and does not slide with Reduce motion on', () => {
    cy.viewport(768, 900);
    cy.visit('/en/learn/cip-1694', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, reduceMotion: 'on' }),
        );
      },
    });
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get('[data-mobile-menu-trigger]')
      .filter(':visible')
      .should('have.length', 1)
      .then(($trigger) => {
        const win = $trigger[0].ownerDocument.defaultView!;
        const seen = new Set<number>();
        const record = () => {
          const sheet = win.document.querySelector('.mobile-menu-sheet');
          if (sheet) seen.add(Math.round(sheet.getBoundingClientRect().left));
          if (seen.size < 9) win.requestAnimationFrame(record);
        };
        record();
        cy.wrap($trigger).click();
        // Both stop at the scrollbar gutter the page keeps while it is locked.
        cy.get('.mobile-menu-sheet').should(($sheet) => {
          const backdrop = win.document
            .querySelector('.mobile-menu-backdrop')!
            .getBoundingClientRect();
          expect([backdrop.left, backdrop.height]).to.deep.equal([0, 900]);
          expect(backdrop.width).to.be.greaterThan(740);
          expect($sheet[0].getBoundingClientRect().right).to.equal(
            backdrop.right,
          );
        });
        cy.wait(500).then(() => expect(seen.size).to.be.at.most(3));
      });
  });
  it('changes language without losing the list page, query or fragment', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/list?page=2#votes', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({
            v: 1,
            theme: 'dark',
            explorer: 'cexplorer',
            governanceActionView: 'govtool',
            adaAmounts: 'short',
            dates: 'relative',
            timeOfDay: 'local',
          }),
        );
      },
    });
    cy.get('html').should('have.attr', 'data-theme', 'dark');
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get('header').not('main header').should('have.length', 1);
    cy.get('header button[aria-label="Language: English"]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.contains('[role="menuitemradio"]', 'Deutsch').click();
    cy.location('pathname').should('equal', '/de/dreps/list');
    cy.location('search').should('equal', '?page=2');
    cy.location('hash').should('equal', '#votes');
    cy.window().then((win) => {
      expect(
        JSON.parse(win.localStorage.getItem('1694.preferences')!),
      ).to.deep.equal({
        v: 1,
        theme: 'dark',
        explorer: 'cexplorer',
        governanceActionView: 'govtool',
        adaAmounts: 'short',
        dates: 'relative',
        timeOfDay: 'local',
        language: 'de',
      });
      expect(win.document.cookie).not.to.match(/language|NEXT_LOCALE|theme/i);
    });
    cy.request('/de').then((response) => {
      expect(response.headers['set-cookie']).to.be.undefined;
    });
  });
  it('applies Light, Dark and System from Preferences', () => {
    cy.viewport(1280, 900);
    cy.visit('/en', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'light' }),
        );
      },
    });
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get('[data-testid="header-wallet-button"]').click();
    cy.get('[data-preferences-entry]').filter(':visible').click();
    cy.contains('[role="dialog"] h4 button', 'Theme').click();
    for (const choice of ['Dark', 'Light', 'System']) {
      cy.contains('[role="dialog"] [role="radio"]', new RegExp(`^${choice}$`))
        .should('be.visible')
        .click();
      cy.window().then((win) => {
        const saved = JSON.parse(
          win.localStorage.getItem('1694.preferences') || '{}',
        );
        expect(saved.theme).to.equal(
          choice === 'System' ? undefined : choice.toLowerCase(),
        );
        let resolved = choice.toLowerCase();
        if (choice === 'System')
          resolved = win.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
        expect(win.document.documentElement.dataset.theme).to.equal(resolved);
      });
    }
  });
  it('opens the existing notification and login contents from the new icon triggers', () => {
    cy.viewport(375, 900);
    cy.visit('/en', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
      },
    });
    cy.get('header[data-header-hydrated=true]').should('exist');
    cy.get('[data-testid="header-search-button"]').click();
    cy.get('[data-testid="global-search-input"]').should('be.focused');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[data-testid="header-search-button"]').should('be.focused');
    cy.get('header [data-testid=header-notifications-button]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.contains('Connect your wallet to see notifications.').should(
      'be.visible',
    );
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('header [data-testid="header-wallet-button"]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.get('[data-testid="wallet-menu-roles"]')
      .filter(':visible')
      .should('have.length', 1)
      .click();
    cy.get('[data-role=stakeholder]').click();
    cy.get('[data-testid="login-modal"]').should('be.visible');
  });
});
