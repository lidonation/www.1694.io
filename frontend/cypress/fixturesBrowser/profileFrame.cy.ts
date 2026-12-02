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

  it('opens the Notes list inside the frame at desktop and mobile widths', () => {
    cy.viewport(1280, 900);
    cy.visit(profile);
    links().contains('Notes').should('have.text', 'Notes').click();
    cy.location('pathname').should('eq', `${profile}/notes`);
    frame();
    current().should('have.text', 'Notes');
    cy.contains('Notes are written by this DRep on 1694.io.').should(
      'be.visible',
    );
    cy.get('article[id^="note-card-"]').should('have.length', 10);
    cy.get('[data-coming-later]').should('not.exist');

    cy.viewport(375, 812);
    cy.visit(profile);
    cy.contains('button', 'Section: Profile').focus();
    cy.contains('button', 'Section: Profile').type('{downArrow}');
    cy.get('[role="menuitemradio"]').then(($rows) =>
      expect([...$rows].map((row) => row.textContent)).to.deep.eq(tabs),
    );
    cy.press(Cypress.Keyboard.Keys.END);
    cy.focused()
      .should('have.attr', 'role', 'menuitemradio')
      .and('contain.text', 'Notes');
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.location('pathname').should('eq', `${profile}/notes`);
    cy.contains('button', 'Section: Notes').should('be.visible');
    cy.get('article[id^="note-card-"]').should('have.length', 10);
  });

  it('keeps cumulative paging in the address and restores it after a reload or Back', () => {
    const notes = `${profile}/notes`;
    cy.viewport(1280, 900);
    cy.visit(`${notes}?page=2`);
    cy.get('article[id^="note-card-"]').should('have.length', 20);
    cy.reload();
    cy.get('article[id^="note-card-"]').should('have.length', 20);
    cy.intercept({
      method: 'GET',
      pathname: '/api/notes/drep/7',
      query: { cursor: '4' },
    }).as('olderNotes');
    cy.contains('a', 'Show older notes').click();
    cy.wait('@olderNotes').its('response.statusCode').should('eq', 200);
    cy.location('search').should('eq', '?page=3');
    cy.get('article[id^="note-card-"]').should('have.length', 23);
    cy.focused().should('have.attr', 'id', 'note-card-3');
    cy.contains('a', 'Show older notes').should('not.exist');
    cy.intercept('GET', `${Cypress.expose('backendUrl')}/notes/3/single`, {
      statusCode: 404,
      body: {},
    }).as('missingNoteDetail');
    cy.get('#note-card-3').contains('a', 'Read note').click();
    cy.location('pathname').should('eq', `${notes}/3`);
    cy.wait('@missingNoteDetail').its('response.statusCode').should('eq', 404);
    cy.go('back');
    cy.location('search').should('eq', '?page=3');
    cy.get('article[id^="note-card-"]').should('have.length', 23);
    cy.focused().should('have.attr', 'id', 'note-card-3');
    cy.visit(`${notes}?page=99`);
    cy.get('article[id^="note-card-"]').should('have.length', 23);
  });

  it('holds the sidebar at either edge on desktop and keeps list-first reading order at every width', () => {
    const notes = `${profile}/notes?page=2`;
    const about = () => cy.contains('button', 'About notes');
    const sidebar = () => about().closest('aside');
    cy.viewport(1280, 1050);
    cy.visit(notes, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          '1694.preferences',
          JSON.stringify({ v: 1, theme: 'light' }),
        );
      },
    });
    cy.window().its('innerHeight').should('eq', 1050);
    about().click().should('have.attr', 'aria-expanded', 'true');
    about().click().should('have.attr', 'aria-expanded', 'false');
    cy.scrollTo(0, 1500, { duration: 100 });
    cy.window().its('scrollY').should('be.closeTo', 1500, 2);
    sidebar().should(($aside) => {
      expect($aside[0].getBoundingClientRect().top).to.be.closeTo(24, 2);
    });
    cy.scrollTo('bottom');
    sidebar().should(($aside) => {
      const footer = $aside[0].ownerDocument.querySelector('footer')!;
      expect($aside[0].getBoundingClientRect().bottom).to.be.at.most(
        footer.getBoundingClientRect().top,
      );
    });
    cy.viewport(1280, 480);
    cy.scrollTo('top');
    about().focus();
    cy.press(Cypress.Keyboard.Keys.ENTER);
    about().should('have.attr', 'aria-expanded', 'true');
    cy.scrollTo(0, 2000);
    sidebar().should(($aside) => {
      const node = $aside[0];
      expect(node.getBoundingClientRect().bottom).to.be.closeTo(456, 2);
      expect(node.scrollHeight).to.equal(node.clientHeight);
    });
    cy.scrollTo('top');
    about().should('be.visible');
    cy.press(Cypress.Keyboard.Keys.SPACE);
    about().should('have.attr', 'aria-expanded', 'false');
    about().blur();
    for (const width of [1280, 768, 375]) {
      cy.viewport(width, 900);
      sidebar().should(($aside) => {
        const node = $aside[0];
        const doc = node.ownerDocument;
        const older = doc.querySelector('a[href$="notes?page=3"]')!;
        expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1);
        expect(
          older.compareDocumentPosition(node) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).not.to.eq(0);
        expect(doc.defaultView!.getComputedStyle(node).position).to.eq(
          width >= 1024 ? 'sticky' : 'static',
        );
      });
    }
    cy.screenshot('profile-notes-375-light');
  });

  it('isolates Notes failures, retries and keeps Timeline usable (#346)', () => {
    const backend = Cypress.expose('backendUrl');
    cy.request(`${backend}/__notes-state?state=failed`);
    cy.visit(`${profile}/notes`);
    frame();
    cy.contains(
      'The notes service did not respond. The rest of this profile is not affected.',
    ).should('be.visible');
    cy.get('main aside').should('not.exist');
    cy.contains('button', 'Try again').should('be.visible');
    cy.request(`${backend}/__notes-state?state=empty`);
    cy.contains('button', 'Try again').click();
    cy.contains('No notes yet.').should('be.visible');
    cy.get('main aside').should('not.exist');
    cy.intercept('GET', `${backend}/dreps/*/activity?*`, {
      items: [],
      nextCursor: null,
      prevCursor: null,
      relocated: false,
      count: 0,
      updatedGroups: [],
      headCursor: null,
    }).as('timelineAfterNotes');
    cy.intercept('GET', `${backend}/dreps/*/activity/figures`, {
      statusCode: 503,
      body: {},
    });
    cy.get('main nav[data-profile-nav]').contains('Timeline').click();
    cy.wait('@timelineAfterNotes');
    current().should('have.text', 'Timeline');
    cy.request(`${backend}/__notes-state?state=normal`);
  });

  it('keeps independent figures failure and long content bounded (#346)', () => {
    const backend = Cypress.expose('backendUrl');
    cy.request(`${backend}/__notes-state?state=figures-failed`);
    cy.visit(`${profile}/notes`);
    cy.contains('The figures could not be loaded.').should('be.visible');
    cy.get('article[id^="note-card-"]').should('have.length', 10);
    cy.contains('button', 'About notes')
      .click()
      .should('have.attr', 'aria-expanded', 'true');
    cy.request(`${backend}/__notes-state?state=long`);
    for (const width of [1536, 1280, 768, 375, 320]) {
      cy.viewport(width, 900);
      cy.visit(`${profile}/notes`);
      cy.contains('Showing 10 of 1,284').should('be.visible');
      cy.get('article h3')
        .first()
        .should('have.css', '-webkit-line-clamp', '3');
      cy.contains('1,197 of 1,284').should(($value: JQuery<HTMLElement>) => {
        const value = $value![0];
        const label = value.previousElementSibling!;
        const row = value.parentElement!;
        if (
          value.getBoundingClientRect().width +
            label.getBoundingClientRect().width +
            8 >
          row.clientWidth
        )
          expect(value.getBoundingClientRect().top).to.be.greaterThan(
            label.getBoundingClientRect().top,
          );
      });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(
          doc.documentElement.clientWidth + 1,
        ),
      );
      cy.screenshot(`notes-long-${width}-light`, { capture: 'viewport' });
    }
    cy.request(`${backend}/__notes-state?state=normal`);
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
          JSON.stringify({ search: '?s=ada&page=2', drepId: id, scrollY: 0 }),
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

  it('answers 503 for a direct visit the API cannot answer, never the unknown-DRep page', () => {
    // #306 owns the direct-visit status; the frame's in-place could-not-load
    // state for in-app navigation is covered by drepProfileLayout.test.tsx.
    cy.request({ url: `/en/dreps/${down}/delegators`, failOnStatusCode: false })
      .its('status')
      .should('eq', 503);
    cy.visit(`/en/dreps/${down}/delegators`, { failOnStatusCode: false });
    cy.get('main [data-system-page="error"]', { timeout: 20000 }).should(
      'be.visible',
    );
    cy.get('[data-system-page="unknown-drep"]').should('not.exist');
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
    cy.contains('button', 'Section: Profile').focus();
    cy.contains('button', 'Section: Profile').type('{downArrow}');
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
