const fixtureSearch = 's=directory-layout-fixture';
const results = () => cy.get('main [data-directory-slot="directory-results"]');
const visibleEntries = () =>
  results().find('[data-testid^="drep-id-"]').filter(':visible');

describe('DRep directory loading (#709)', () => {
  it('shows the directory frame before slow rows on a client navigation from Home', () => {
    cy.viewport(1280, 900);
    cy.visit('/en');
    cy.document().then((homeDocument) => {
      cy.get('a[href="/en/dreps/list"]').filter(':visible').first().click();
      cy.location('pathname').should('eq', '/en/dreps/list');
      cy.document().should('eq', homeDocument);
    });
    cy.get('main h1:visible')
      .should('have.length', 1)
      .and('have.text', 'DReps');
    cy.get('main [data-directory-frame] header p')
      .should('be.visible')
      .and('contain.text', 'Delegated representatives');
    cy.get(
      'main [data-directory-slot="discovery-toolbar"] input[type="search"]',
    )
      .should('be.visible')
      .and('be.enabled');
    results()
      .find('[data-directory-loader-row="table"]')
      .first()
      .should('be.visible');
    visibleEntries()
      .first()
      .find('a')
      .should('have.attr', 'href')
      .and('match', /^\/en\/dreps\/drep1[^/]+\/timeline$/);
    results().find('[data-directory-loader-row]').should('not.exist');
  });
});

describe('Responsive DRep list (#294)', () => {
  for (const width of [320, 375, 767, 768, 800, 1023, 1024, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: readable identity and figures without horizontal scrolling`, () => {
        cy.viewport(width, 900);
        cy.visit(`/en/dreps/list?${fixtureSearch}`, {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        visibleEntries().should('have.length', 4);
        visibleEntries()
          .first()
          .find('button[aria-label^="Show full DRep ID"]')
          .click();
        cy.get('[role="dialog"]').filter(':visible').should('be.visible');
        cy.press(Cypress.Keyboard.Keys.ESC);
        cy.get('[role="dialog"]').should('not.exist');
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width + 1),
        );
        results()
          .find('table')
          .should(width < 768 ? 'not.be.visible' : 'be.visible');
        if (width >= 768) {
          results()
            .find('th')
            .filter(':visible')
            .should('have.length', width >= 1024 ? 6 : 3);
          results()
            .find('thead button')
            .filter(':visible')
            .should('have.length', width >= 1024 ? 4 : 0);
          visibleEntries()
            .first()
            .find('a')
            .should('have.css', 'white-space', 'nowrap');
          visibleEntries()
            .first()
            .then(($row) =>
              expect($row[0].getBoundingClientRect().height).to.be.at.least(
                width >= 1024 ? 68 : 92,
              ),
            );
        } else {
          visibleEntries()
            .first()
            .find('h3 a')
            .should('contain.text', '山田 太郎');
          visibleEntries()
            .first()
            .find('h3 a')
            .then(($name) => {
              const name = $name[0];
              const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
              expect(
                name.getBoundingClientRect().height,
                'at most two name lines',
              ).to.be.at.most(lineHeight * 2 + 1);
            });
          visibleEntries().first().find('dt').should('have.length', 4);
          results()
            .find('nav[aria-label="Pagination"] button')
            .filter(':visible')
            .should('have.length', 2);
          results()
            .find('nav[aria-label="Pagination"]')
            .should('contain.text', 'Page 1 of 51');
        }
        visibleEntries()
          .first()
          .find('[role="img"]')
          .filter(':visible')
          .each(($value) => {
            const value = $value[0];
            expect(value.scrollWidth, 'complete monetary figure').to.be.at.most(
              value.clientWidth + 1,
            );
            const box = value.getBoundingClientRect();
            expect(box.left).to.be.at.least(0);
            expect(box.right).to.be.at.most(width);
          });
        visibleEntries()
          .filter('[data-testid*="drep_always_"]')
          .each(($option) => {
            expect($option).to.contain.text('Automatic option');
            expect($option).to.contain.text(
              'Not a person: a fixed vote on every action',
            );
            expect($option.find('button')).to.have.length(0);
          });
        cy.screenshot(`directory-list-${width}-${theme}`);
      });
    }
  }

  it('sort headings update the URL and synchronize the toolbar, preserving search', () => {
    cy.viewport(1280, 900);
    cy.visit(`/en/dreps/list?${fixtureSearch}&page=3`);
    results().contains('thead button', 'Votes').click();
    cy.location('search').should('include', 'sort=votes&order=desc');
    cy.location('search')
      .should('include', fixtureSearch)
      .and('include', 'page=1');
    results()
      .find('th[aria-sort]')
      .should('have.length', 1)
      .and('have.attr', 'aria-sort', 'descending');
    cy.get('[role="combobox"]')
      .filter(':visible')
      .should('contain.text', 'Votes, most first');
    results().contains('thead button', 'Votes').click();
    cy.location('search').should('include', 'order=asc');
    results()
      .find('th[aria-sort]')
      .should('have.attr', 'aria-sort', 'ascending');
  });

  it('page changes focus the result count, scroll the list, and keep filters', () => {
    cy.viewport(375, 900);
    cy.visit(`/en/dreps/list?${fixtureSearch}&on_chain=active`);
    results().find('nav').contains('button', 'Next').click();
    cy.location('search')
      .should('include', 'page=2')
      .and('include', 'on_chain=active');
    cy.get('#directory-result-count')
      .should('have.focus')
      .and('contain.text', '1,224');
    cy.window().its('scrollY').should('be.greaterThan', 0);
    results().find('nav').should('contain.text', 'Page 2 of 51');
  });

  it('cold startup keeps filter, page and keyboard profile activation working (#700)', () => {
    cy.viewport(1280, 900);
    cy.visit(`/en/dreps/list?${fixtureSearch}`);
    cy.get('[role="combobox"]')
      .filter(':visible')
      .contains('Status: Any')
      .click();
    cy.contains('[role="option"]', 'Active').click();
    cy.location('search').should('include', 'on_chain=active');
    results().find('nav').contains('button', 'Next').click();
    cy.location('search')
      .should('include', fixtureSearch)
      .and('include', 'on_chain=active')
      .and('include', 'page=2');
    cy.get('#directory-result-count').should('have.focus');
    visibleEntries()
      .first()
      .find('a')
      .then(($link) => {
        const href = $link.attr('href');
        expect(href).to.match(/^\/en\/dreps\/drep1[^/]+\/timeline$/);
        cy.request(String(href)).then((response) => {
          expect(response.status).to.equal(200);
        });
        cy.wrap($link).focus();
        cy.press(Cypress.Keyboard.Keys.ENTER);
        cy.location('pathname').should('eq', href);
      });
  });

  it('exact currency is available on focus and hover, not only to assistive technology', () => {
    cy.viewport(1280, 900);
    cy.visit(`/en/dreps/list?${fixtureSearch}`);
    visibleEntries().first().find('button[aria-label^="Copy DRep ID"]').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.attr', 'aria-label', '₳\u00a0312,400,000.00');
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should('contain.text', '₳\u00a0312,400,000.00');
    visibleEntries()
      .first()
      .find('[role="img"]')
      .first()
      .blur()
      .trigger('pointerenter', {
        eventConstructor: 'PointerEvent',
        pointerType: 'mouse',
      });
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should('contain.text', '₳\u00a0312,400,000.00');
  });

  it('shared informational tables retain their default layout', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps');
    cy.get('#what-dreps-vote-on table').should('be.visible');
    cy.get('#what-dreps-vote-on th').should('have.length', 2);
    cy.get('#what-dreps-vote-on td').first().should('have.class', 'px-space-4');
    cy.viewport(375, 900);
    cy.get('#what-dreps-vote-on table').should('not.be.visible');
    cy.get('#what-dreps-vote-on ul').should('be.visible');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(376),
    );
  });

  it('profile href is stable despite saved tabs and supports keyboard/new-tab navigation', () => {
    cy.viewport(1280, 900);
    cy.visit(`/en/dreps/list?${fixtureSearch}`, {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          'DREP_LAST_TAB_drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w',
          'votes',
        );
      },
    });
    visibleEntries()
      .first()
      .find('a')
      .should('have.attr', 'href')
      .then((href) => {
        expect(href).to.match(/^\/en\/dreps\/drep1/);
        expect(href).not.to.contain('/id/');
        visibleEntries().first().find('a').focus().should('have.focus');
        // A browser new-tab action reads this unmodified anchor, not a handler.
        cy.request({ url: String(href), followRedirect: false })
          .its('status')
          .should('eq', 200);
        visibleEntries()
          .first()
          .find('a')
          .then(($link) => {
            const document = $link[0].ownerDocument;
            let preventedByApp: boolean | undefined;
            const suppressNativeTab = (event: MouseEvent) => {
              preventedByApp = event.defaultPrevented;
              event.preventDefault(); // avoid opening a real Cypress/Electron tab
            };
            document.addEventListener('click', suppressNativeTab, {
              once: true,
            });
            $link[0].dispatchEvent(
              new MouseEvent('click', {
                bubbles: true,
                cancelable: true,
                ctrlKey: true,
              }),
            );
            expect(
              preventedByApp,
              'modified click remains a native link action',
            ).to.equal(false);
          });
      });
  });
});
