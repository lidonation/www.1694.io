const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const down = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const profile = `/en/dreps/${id}`;
const tabs = ['Profile', 'Timeline', 'Votes', 'Delegators', 'Notes'];

const links = () => cy.get('main nav[data-profile-nav] a');
const current = () =>
  cy.get('main nav[data-profile-nav] [aria-current="page"]');

function frame(name = 'Ada Lovelace') {
  cy.get('main h1').should('have.length', 1).and('have.text', name);
  cy.get('main [data-profile-frame]').should('have.length', 1);
}

describe('Profile frame (#304)', () => {
  it('opens the tab the address names, whatever tab was used last', () => {
    cy.viewport(1280, 900);
    cy.visit(`${profile}/votes`, {
      onBeforeLoad(win) {
        win.localStorage.setItem(`DREP_LAST_TAB_${id}`, 'timeline');
      },
    });
    frame();
    current().should('have.text', 'Votes');
    links().then(($links) =>
      expect([...$links].map((link) => link.textContent)).to.deep.eq(tabs),
    );
    cy.get('main h2#profile-section-title')
      .should('have.text', 'Votes')
      .and('have.class', 'sr-only');
    // Cleared once the app has hydrated, so the check retries.
    cy.window().should((win) =>
      expect(win.localStorage.getItem(`DREP_LAST_TAB_${id}`)).to.eq(null),
    );
    cy.visit(profile);
    current().should('have.text', 'Profile');
    cy.location('pathname').should('eq', profile);
  });

  it('opens Notes as a coming-soon page inside the frame without asking for notes', () => {
    const noteRequests: string[] = [];
    cy.intercept({ url: /\/api\/.*notes?(\/|\?|$)/i }, (request) => {
      noteRequests.push(request.url);
    });
    cy.viewport(1280, 900);
    cy.visit(profile);
    links().contains('Notes').should('have.text', 'Notes').click();
    cy.location('pathname').should('eq', `${profile}/notes`);
    frame();
    current().should('have.text', 'Notes');
    cy.get('[data-coming-later]').within(() => {
      cy.contains('Coming soon').should('be.visible');
      cy.get('h3').should('have.text', 'Notes').and('be.visible');
      cy.contains(
        'Ada Lovelace’s notes will be listed here. Their votes and delegation changes are on the Timeline.',
      ).should('be.visible');
    });
    cy.get('head meta[name="robots"]')
      .should('have.attr', 'content')
      .and('include', 'noindex');
    cy.then(() => expect(noteRequests).to.deep.eq([]));

    cy.viewport(375, 812);
    cy.visit(profile);
    cy.contains('button', 'Section: Profile').focus().type('{downArrow}');
    cy.get('[role="menuitemradio"]').then(($rows) =>
      expect([...$rows].map((row) => row.textContent)).to.deep.eq(tabs),
    );
    cy.contains('[role="menuitemradio"]', 'Notes').click();
    cy.location('pathname').should('eq', `${profile}/notes`);
    cy.contains('button', 'Section: Notes').should('be.visible');
    cy.get('[data-coming-later]').should('be.visible');
  });

  it('goes back to the list view this tab left, or to the plain directory', () => {
    cy.viewport(1280, 900);
    cy.visit(profile);
    cy.get('main [data-profile-back]')
      .should('have.text', 'Back to DReps')
      .and('have.attr', 'href', '/en/dreps/list');
    cy.visit(profile, {
      onBeforeLoad(win) {
        win.sessionStorage.setItem(
          '1694.directoryReturn',
          '/dreps/list?s=ada&page=2',
        );
      },
    });
    cy.get('main [data-profile-back]').should(
      'have.attr',
      'href',
      '/en/dreps/list?s=ada&page=2',
    );
    cy.get('main nav[aria-label="Breadcrumb"] a').then(($trail) =>
      expect([...$trail].map((a) => a.getAttribute('href'))).to.deep.eq([
        '/en',
        '/en/dreps/list?s=ada&page=2',
      ]),
    );
    cy.get('main nav[aria-label="Breadcrumb"] [aria-current="page"]').should(
      'have.text',
      'Ada Lovelace',
    );
  });

  it('does not call a failed lookup unknown, and keeps the navigation usable', () => {
    let failing = true;
    cy.intercept('GET', '**/api/dreps/*/voter', (request) => {
      if (failing) request.continue();
      else request.reply({ statusCode: 404, body: {} });
    });
    cy.viewport(1280, 900);
    cy.visit(`/en/dreps/${down}/delegators`);
    cy.get('main [data-system-page="error"]', { timeout: 20000 })
      .should('contain.text', 'We could not load this profile')
      .and('contain.text', 'Your wallet and settings are not affected.');
    cy.get('main h1').should('have.length', 1);
    cy.get('[data-system-page="unknown-drep"]').should('not.exist');
    links().should('have.length', 5);
    current().should('have.text', 'Delegators');
    cy.then(() => {
      failing = false;
    });
    cy.contains('button', 'Try again').click();
    cy.get('[data-system-page="unknown-drep"]', { timeout: 20000 }).should(
      'be.visible',
    );
  });

  it('answers 404 for an unknown DRep on every tab and shows the unknown-DRep page', () => {
    for (const tab of ['', '/timeline', '/votes', '/delegators', '/notes'])
      cy.request({
        url: `/en/dreps/drep1unknown${tab}`,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 404);
    cy.visit('/en/dreps/drep1unknown/votes', { failOnStatusCode: false });
    cy.get('[data-system-page="unknown-drep"]').should('be.visible');
    cy.get('main h1').should('have.length', 1);
    cy.get('[data-profile-frame]').should('not.exist');
  });

  it('gives an automatic option three destinations and sends Votes and Notes to Profile', () => {
    const option = '/en/dreps/drep_always_abstain';
    cy.viewport(1280, 900);
    cy.visit(`${option}/notes`);
    cy.location('pathname').should('eq', option);
    frame('Always Abstain');
    links().then(($links) =>
      expect([...$links].map((link) => link.textContent)).to.deep.eq([
        'Profile',
        'Timeline',
        'Delegators',
      ]),
    );
    cy.viewport(375, 812);
    cy.contains('button', 'Section: Profile').focus().type('{downArrow}');
    cy.get('[role="menuitemradio"]').should('have.length', 3);
  });

  for (const width of [375, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`keeps the ${width}px ${theme} frame inside the page with every destination reachable`, () => {
        cy.viewport(width, 900);
        cy.visit(profile, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        frame();
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
        );
        if (width < 768) {
          links().should('not.be.visible');
          cy.contains('button', 'Section: Profile').should('be.visible');
        } else {
          links().filter(':visible').should('have.length', 5);
        }
        cy.get('main [data-profile-back]').focus().should('have.focus');
        cy.screenshot(`profile-frame-${width}-${theme}`);
      });
    }
  }
});

export {};
