export {};

declare global {
  interface Window {
    themeFrames: { theme: string | undefined; background: string }[];
  }
}

const preferencesKey = '1694.preferences';

function systemScheme(value: 'light' | 'dark') {
  return cy.then(() =>
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { features: [{ name: 'prefers-color-scheme', value }] },
    }),
  );
}

function trackFrames(win: Window) {
  win.themeFrames = [];
  function sample() {
    if (win.document.body) {
      win.themeFrames.push({
        theme: win.document.documentElement.dataset.theme,
        background: win.getComputedStyle(win.document.documentElement)
          .backgroundColor,
      });
    }
    if (win.themeFrames.length < 120) win.requestAnimationFrame(sample);
  }
  win.requestAnimationFrame(sample);
}

function assertDarkFrames() {
  cy.window().should((win) => {
    expect(win.themeFrames.length).to.be.greaterThan(0);
    for (const frame of win.themeFrames) {
      expect(frame.theme).to.equal('dark');
      expect(frame.background).to.equal('rgb(11, 16, 32)');
    }
  });
}

describe('device theme before first paint', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps?*', { fixture: 'drepresexample.json' });
    // Hold hydration back to exercise the inline bootstrap, not just the hook.
    cy.intercept('GET', '**/_next/static/**/*.js', (request) => {
      request.on('response', (response) => {
        response.setDelay(300);
      });
      request.continue();
    });
    systemScheme('light');
  });

  afterEach(() => {
    systemScheme('light');
  });

  it('restores Dark on reload and never renders a light frame', () => {
    cy.visit('/en/dreps/list', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          preferencesKey,
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
        trackFrames(win);
      },
    });
    assertDarkFrames();
    cy.get('body').should('have.css', 'color', 'rgb(238, 241, 248)');
    cy.get('[class~="bg-surface-raised"]')
      .first()
      .should('have.css', 'background-color', 'rgb(20, 27, 49)');
    cy.get('footer').should('have.attr', 'data-theme', 'dark');
    cy.get('.footer-independence').should(
      'have.css',
      'color',
      'rgb(163, 174, 196)',
    );
    cy.on('window:before:load', trackFrames);
    cy.reload();
    assertDarkFrames();
    cy.window().then((win) => {
      expect(
        JSON.parse(win.localStorage.getItem(preferencesKey)!),
      ).to.deep.equal({ v: 1, theme: 'dark' });
      expect(win.document.cookie).not.to.contain('theme');
      expect(win.localStorage.getItem('mui-mode')).to.equal(null);
    });
  });

  it('starts System in OS dark, then follows OS changes without a reload', () => {
    systemScheme('dark');
    cy.visit('/en/dreps/list', {
      onBeforeLoad(win) {
        win.localStorage.removeItem(preferencesKey);
        trackFrames(win);
      },
    });
    assertDarkFrames();
    systemScheme('light');
    cy.get('html').should('have.attr', 'data-theme', 'light');
    systemScheme('dark');
    cy.get('html').should('have.attr', 'data-theme', 'dark');
  });

  it('keeps profile tabs and populated proposal cards readable in Dark', () => {
    const drepId = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
    const metadata = {
      body: {
        givenName: 'Theme example DRep',
        objectives: 'Readable profile text',
      },
    };
    cy.intercept('GET', '**/dreps/*/voter', {
      view: drepId,
      drep_id: 1,
      type: 'drep',
      active: true,
      metadata: { json_metadata: metadata },
    });
    cy.intercept('GET', '**/dreps/*/metadata', metadata);
    cy.intercept('GET', '**/dreps/*/governance-participation', {
      total_actions: 5,
      participation: 4,
      non_participation: 1,
    });
    cy.intercept('GET', '**/dreps/*/rationale-rate', {
      snapshotEpoch: 1509,
      verified: 0,
      votes: 0,
    });
    cy.intercept('GET', '**/analytics/dreps/*/voting-power?*', (request) => {
      const params = new URL(request.url).searchParams;
      request.reply({
        source: 'dbsync',
        unit: 'lovelace',
        from: Number(params.get('from')),
        to: Number(params.get('to')),
        epochs: [],
      });
    });
    cy.visit(`/en/dreps/${drepId}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          preferencesKey,
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
      },
    });
    cy.contains('a[aria-current="page"]', 'Profile').should(
      'have.css',
      'color',
      'rgb(238, 241, 248)',
    );
    cy.contains('Readable profile text').should('be.visible');
    cy.intercept('GET', '**/funding-groups', {
      fixture: 'funding-groups.json',
    });
    cy.intercept('GET', '**/actions-proposals*', {
      fixture: 'cycle-proposal-list.json',
    });
    cy.intercept('GET', '**/actions-proposals/freshness*', {
      isEmpty: false,
      isStale: false,
      newestUpdatedAt: '2026-11-21T00:00:00Z',
      ageDays: 0,
    });
    cy.visit('/en/cardano-governance-proposals');
    cy.contains('h3', 'for Midgard - Optimistic Rollups').should(
      'have.css',
      'color',
      'rgb(238, 241, 248)',
    );
    cy.get('footer').should('have.attr', 'data-theme', 'dark');
    cy.get('.footer-independence').should(
      'have.css',
      'color',
      'rgb(163, 174, 196)',
    );
  });
});
