import { timelineFiguresFixture } from '../../../src/tests/fixtures/timeline';

describe('DRep nav opens the list, list links back to overview (issue 232)', () => {
  it('routes the desktop DReps nav entry to the list page', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps');

    cy.get('header nav a[href="/en/dreps/list"]')
      .filter(':visible')
      .should('be.visible')
      .and('contain.text', 'DReps')
      .and('have.attr', 'href', '/en/dreps/list');
    cy.get('header nav a[href="/en/dreps/list"]').filter(':visible').click();

    cy.location('pathname').should('eq', '/en/dreps/list');
  });

  it('routes the mobile DReps nav entry to the list page', () => {
    cy.viewport('iphone-x');
    cy.visit('/en/dreps', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'dark' }),
        );
      },
    });
    cy.get('header button[aria-label="Theme: Dark"]').should('exist');

    cy.get('.header-mobile-trigger button')
      .filter(':visible')
      .should('be.visible')
      .click();
    cy.get('[role="dialog"] nav a[href="/en/dreps/list"]')
      .filter(':visible')
      .should('be.visible')
      .and('have.attr', 'href', '/en/dreps/list');
    cy.get('[role="dialog"] nav a[href="/en/dreps/list"]')
      .filter(':visible')
      .click();

    cy.location('pathname').should('eq', '/en/dreps/list');
  });

  it('shows a What is a DRep? CTA on the list heading row', () => {
    cy.visit('/en/dreps/list');

    // Query the streamed frame afresh on each retry instead of keeping an H1
    // from a loading frame that hydration can replace.
    cy.get('[data-directory-frame] > header').should(($header) => {
      expect($header).to.be.visible;
      expect($header.find('h1')).to.be.visible;
      expect($header.find('h1')).to.contain.text('DReps');
      expect($header.find('a[href="/en/dreps"]')).to.be.visible;
      expect($header.find('a[href="/en/dreps"]')).to.contain.text(
        'What is a DRep?',
      );
    });
  });

  it('follows What is a DRep? back to the overview', () => {
    cy.visit('/en/dreps/list');

    cy.contains('a', 'What is a DRep?').click();

    cy.location('pathname').should('eq', '/en/dreps');
  });
});

for (const width of [375, 1280, 1536]) {
  it(`search/filter/sort/page/profile/Back retains the URL at ${width}px`, () => {
    cy.viewport(width, 900);
    cy.fixture<typeof import('../../fixtures/directoryAcceptance.json')>(
      'directoryAcceptance.json',
    ).then(({ page2, ...fixture }) => {
      cy.intercept('GET', '**/dreps?*', (request) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
        request.reply({
          ...fixture,
          currentPage: page,
          data: page === 2 ? page2.data : fixture.data,
        });
      });
    });
    cy.intercept('GET', '**/dreps/*/metadata', {
      body: { givenName: 'Acceptance profile' },
    });
    cy.intercept('GET', '**/dreps/*/voter', {
      view: 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
      type: 'scripted',
      active: true,
      retired: false,
      metadata: {
        json_metadata: { body: { givenName: 'Acceptance profile' } },
      },
    });
    cy.intercept('GET', '**/dreps/*/activity?*', {
      items: [],
      nextCursor: null,
      prevCursor: null,
      relocated: false,
      count: 0,
      updatedGroups: [],
      headCursor: null,
    });
    cy.intercept('GET', '**/dreps/*/activity/figures', (request) => {
      const canonicalDrepId = new URL(request.url).pathname.split('/')[2];
      request.reply({ ...timelineFiguresFixture, canonicalDrepId });
    });
    cy.intercept('GET', '**/dreps/*/governance-participation', {
      participation: 0,
      total_actions: 0,
      non_participation: 0,
      rate: null,
      reason: 'no_closed_actions',
      window: { kind: 'since_registration', registration_epoch: 100 },
    });
    cy.visit('/en/dreps/list');
    const frame = () => cy.get('main [data-directory-frame]');
    frame()
      .find('input[type="search"]')
      .clear()
      .type('directory-acceptance-fixture{enter}');
    // Search writes the URL after a 300ms debounce. Wait for it to land so a
    // late search write cannot replace the filter and sort chosen next.
    cy.location('search').should('contain', 's=directory-acceptance-fixture');
    if (width < 1024) {
      frame().contains('button', 'Filters').click();
      cy.get('[role="dialog"]').contains('label', 'Active').click();
      cy.get('[role="dialog"]')
        .contains('button', /Show .*DReps/)
        .click();
    } else {
      frame().contains('[role="combobox"]', 'Status: Any').click();
      cy.contains('[role="option"]', /^Active$/).click();
    }
    cy.location('search').should('contain', 'on_chain=active');
    frame()
      .contains('[role="combobox"]', 'Voting power, high to low')
      .filter(':visible')
      .click();
    cy.contains('[role="option"]', 'Votes, most first').click();
    cy.location('search')
      .should('contain', 'sort=votes')
      .and('contain', 'on_chain=active');
    frame().contains('button', 'Next').click();
    cy.location('search').should('contain', 'page=2');
    cy.get('#directory-result-count')
      .should('have.focus')
      .and('have.attr', 'aria-live', 'polite');
    cy.location('search').then((query) => {
      frame().should('contain.text', 'Acceptance page 2 DRep');
      frame()
        .find('[data-testid^="drep-id-"]')
        .filter(':visible')
        .first()
        .find('a')
        .first()
        .click();
      // The profile frame (#304) owns the page heading.
      cy.get('[data-profile-kind="scripted"]').should('exist');
      cy.get('main h1').should('have.text', 'Acceptance profile');
      cy.go('back');
      cy.location('pathname').should('eq', '/en/dreps/list');
      cy.location('search').should('eq', query);
      frame()
        .find('[data-testid^="drep-id-"]')
        .filter(':visible')
        .should('have.length', 24);
      // Page one also has 24 rows: prove Back restored page two's data.
      frame().should('contain.text', 'Acceptance page 2 DRep');
    });
  });
}
