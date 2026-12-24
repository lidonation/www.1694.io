describe('DRep directory public navigation', () => {
  for (const locale of ['en', 'de']) {
    it(`renders fetched rows and locale-safe navigation in ${locale}`, () => {
      cy.intercept('GET', '**/dreps?*', { fixture: 'drepresexample.json' });
      cy.visit(`/${locale}/dreps/list`);
      cy.get('#directory-result-count')
        .should('have.attr', 'aria-live', 'polite')
        .and('have.attr', 'aria-atomic', 'true');
      cy.get('[data-testid^="drep-id-"]')
        .filter(':visible')
        .should('have.length.greaterThan', 0);
      cy.get('header nav a[aria-current="page"]').should(
        'have.attr',
        'href',
        `/${locale}/dreps/list`,
      );
    });
  }
});

describe('a DRep with an unverified name on a 320px screen', () => {
  for (const locale of ['en', 'de', 'sw', 'vi']) {
    it(`fits the row, shows the name and holds still for a handle in ${locale}`, () => {
      const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
      let release: (() => void) | undefined;
      cy.viewport(320, 900);
      cy.fixture('directoryAcceptance.json').then((page) => {
        const row = page.data[0];
        cy.intercept('GET', '**/dreps?*', {
          ...page,
          data: [
            { ...row, given_name: 'Governance', metadataStatus: 'unverified' },
          ],
          totalItems: 1,
          totalPages: 1,
          currentPage: 1,
        });
      });
      cy.intercept('POST', '**/handles/lookup', (request) => {
        return new Cypress.Promise<void>((resolve) => {
          release = () => {
            request.reply({
              results: {
                [id]: {
                  handle: 'abcdefghijkl@abcdefghijklmno',
                  kind: 'drep',
                  checkedAt: '2026-12-18T12:00:00Z',
                },
              },
              pending: [],
            });
            resolve();
          };
        });
      }).as('handle');
      cy.visit(`/${locale}/dreps/list`);
      // Measured from the row, so a page still scrolling cannot look like a shift.
      const boxInRow = (slot: HTMLElement) => {
        const box = slot.getBoundingClientRect();
        const row = slot.closest('h3')!.getBoundingClientRect();
        return {
          left: Math.round(box.left - row.left),
          top: Math.round(box.top - row.top),
          width: Math.round(box.width),
          height: Math.round(box.height),
          rowHeight: Math.round(row.height),
        };
      };
      const noSidewaysScroll = () =>
        cy.document().should((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(
            doc.documentElement.clientWidth,
          );
        });
      cy.contains('main h3 a:visible', 'Governance').should(($name) => {
        expect($name[0].scrollWidth, 'name width').to.be.greaterThan(60);
        expect($name[0].scrollWidth).to.be.at.most($name[0].clientWidth);
      });
      noSidewaysScroll();
      // Handles are looked up only for rows on screen.
      cy.contains('main h3 a:visible', 'Governance').scrollIntoView();
      cy.get('main h3 [data-handle-slot]:visible')
        .should('be.empty')
        .then(($slot) => {
          const box = boxInRow($slot[0]);
          // Squeezed beside a long badge, a handle shows only a few characters.
          expect(box.width, 'handle box width').to.be.at.least(80);
          cy.wrap(null)
            .should(() => expect(release).to.be.a('function'))
            .then(() => release!());
          cy.wait('@handle');
          cy.get('main h3 [data-handle-slot]:visible')
            .should('not.be.empty')
            .should(($next) => expect(boxInRow($next[0])).to.deep.equal(box));
        });
      noSidewaysScroll();
    });
  }

  it('keeps the name readable in the profile heading', () => {
    const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
    const api = Cypress.expose('backendUrl');
    cy.viewport(320, 900);
    cy.fixture('directoryAcceptance.json').then((page) => {
      cy.intercept('GET', `${api}/dreps?*`, {
        ...page,
        data: [page.data[0]],
        totalItems: 1,
        totalPages: 1,
      });
    });
    cy.intercept('GET', `${api}/dreps/*/**`, (request) => request.continue());
    cy.intercept('GET', `${api}/dreps/*/voter`, {
      view: id,
      type: 'drep',
      active: true,
      retired: false,
      metadata: null,
      unverified_name: 'Governance Alliance',
    });
    cy.visit('/de/dreps/list');
    cy.get(`main h3 a[href*="${id}"]`).filter(':visible').click();
    cy.contains('main h1 > span', 'Governance Alliance', {
      timeout: 25000,
    }).should(($name) => {
      const { width, height } = $name[0].getBoundingClientRect();
      expect(width, 'name width').to.be.greaterThan(200);
      expect(height, 'name height').to.be.lessThan(100);
    });
  });
});
const recoveryResults = () =>
  cy.get('main [data-directory-slot="directory-results"]').filter(':visible');
it('intercepted empty and 500 responses remain distinct and preserve the query', () => {
  cy.intercept('GET', '**/dreps?*', {
    statusCode: 500,
    body: { error: 'unavailable' },
  }).as('initialFailure');
  cy.visit('/en/dreps/list?s=directory-state-error');
  recoveryResults()
    .contains('We could not load the DReps')
    .should('be.visible');
  recoveryResults()
    .contains('button', 'Try again', { timeout: 15000 })
    .should('not.be.disabled');
  cy.intercept('GET', '**/dreps?*', {
    statusCode: 500,
    body: { error: 'unavailable' },
  }).as('failedList');
  recoveryResults()
    .contains('button', 'Try again')
    .should('not.be.disabled')
    .click();
  cy.wait('@failedList');
  recoveryResults().contains('No DReps match').should('not.exist');
  recoveryResults()
    .contains('button', 'Try again', { timeout: 15000 })
    .should('not.be.disabled');
  cy.intercept('GET', '**/dreps?*', {
    body: { data: [], totalItems: 0, currentPage: 1, totalPages: 0 },
  }).as('emptyList');
  recoveryResults().contains('button', 'Try again').click();
  cy.wait('@emptyList');
  recoveryResults().contains('h3', 'No DReps match').should('be.visible');
  cy.location('search').should('contain', 's=directory-state-error');
});

export {};
