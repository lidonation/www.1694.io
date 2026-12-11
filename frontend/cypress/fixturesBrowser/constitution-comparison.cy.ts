import 'cypress-axe';

const route = '/learn/cardano-governance-constitution';
const pair = '?from=1.0&to=2.4';
const root = '.constitution-comparison';
const hydrated = () =>
  cy.get(`${root} [data-comparison-hydrated]`).should('exist');
const visit = (query = pair, locale = 'en') => {
  cy.visit(`/${locale}${route}${query}`);
  hydrated();
};
// Electron's cy.press sends Enter as a keydown but never runs a native
// button's click for it, so the focused button is clicked; a real Enter on
// it fires the same click.
const activate = (name: string) =>
  cy.get(`button[aria-label="${name}"]`).focus().should('have.focus').click();

describe('Constitution comparison', () => {
  it('uses the API summary, ordered sections, text cues and keyboard change targets', () => {
    cy.viewport(1280, 900);
    visit();
    cy.get(`${root} .comparison-figures dd`).then(($values) => {
      expect([...$values].map((node) => node.textContent)).to.deep.equal([
        '0',
        '1',
        '1',
        '2',
      ]);
    });
    cy.get(`${root} nav.cip-contents a`).should('have.length', 4);
    cy.contains('Was Section 9, Article IV.').should('be.visible');
    cy.get(`${root} nav.cip-contents`).should(
      'contain.text',
      'Section 4, Article II in Cardano Constitution 1 (v1.0)',
    );
    cy.get(`${root} .comparison-text ins, ${root} .comparison-text del`).each(
      ($mark) => {
        const add = $mark.is('ins');
        expect($mark.children().first()).to.have.class('sr-only');
        expect($mark.children().first().text()).to.equal(
          add ? 'Added: ' : 'Removed: ',
        );
        if ($mark.is(':visible'))
          cy.wrap($mark)
            .should(
              'have.css',
              'text-decoration-line',
              add ? 'underline' : 'line-through',
            )
            .and('have.css', 'text-decoration-thickness', '2px');
      },
    );
    cy.get('section#s-3-section-3')
      .should('have.attr', 'lang', 'en')
      .and('have.attr', 'aria-labelledby', 's-3-section-3-title');
    activate('Next change');
    cy.focused().should('have.attr', 'id', 'constitution-change-1');
    activate('Next change');
    cy.focused().should('have.attr', 'id', 'constitution-change-2');
    activate('Previous change');
    cy.focused().should('have.attr', 'id', 'constitution-change-1');
    cy.contains('[role=status]', 'Change 1 of 3: Section 3, Article I');
    cy.get('nav a[aria-current=location]').should(
      'have.attr',
      'href',
      '#s-3-section-3',
    );
  });

  it('offers counted folds, long-change expansion, and a shareable wide layout only', () => {
    cy.viewport(1024, 900);
    visit();
    cy.contains('button', '2 unchanged sections').should('be.visible');
    cy.contains('button', '2 unchanged paragraphs').should('be.visible');
    cy.contains('button', '2 unchanged paragraphs').focus().type('{enter}');
    cy.contains('Unchanged first paragraph.').should('be.visible');
    cy.get('[role=switch]').filter(':visible').should('have.length', 1).click();
    cy.get('.comparison-text [data-slot=collapsible-trigger]').should(
      'not.contain.text',
      'unchanged',
    );
    cy.contains('button', 'Side by side').click();
    cy.location('search').should('include', 'view=side');
    cy.reload();
    hydrated();
    cy.contains('button', 'Side by side').should(
      'have.attr',
      'aria-pressed',
      'true',
    );
    cy.get('#s-3-section-3 .grid p')
      .filter(':contains("We use")')
      .should('have.length', 2);
    cy.viewport(320, 900);
    cy.contains('button', 'Side by side').should('not.be.visible');
    cy.contains('button', 'Changed sections (4)').should('be.visible').click();
    cy.contains('a', 'Section 4, Article II in').filter(':visible').click();
    cy.location('hash').should('eq', '#s-4-section-4');
    cy.focused().should('have.attr', 'id', 's-4-section-4');
    cy.contains('button', 'Show the rest of this change (38 words)')
      .focus()
      .type('{enter}');
    cy.contains('button', 'Show less').should('be.visible');
    cy.contains('button', 'Show the rest of this change (38 words)').click();
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(320),
    );
  });

  it('restores a previous pair from history and keeps keyboard focus during selection', () => {
    visit();
    cy.get(`${root} [role=combobox]`).first().focus();
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.get('[role=option][aria-selected=true]').should('have.focus');
    cy.press(Cypress.Keyboard.Keys.UP);
    cy.focused().should('contain.text', 'Constitution v2.0');
    cy.press(Cypress.Keyboard.Keys.ENTER);
    cy.location('search').should('equal', '?from=2.0&to=2.4');
    cy.get(`${root} [role=combobox]`)
      .first()
      .should('have.focus')
      .and('contain.text', 'Constitution v2.0');
    cy.go('back');
    cy.location('search').should('equal', pair);
    cy.get(`${root} [role=combobox]`)
      .first()
      .should('contain.text', 'Cardano Constitution 1 (v1.0)');
  });

  it('shows same-version, equal-text hashes, and unavailable-source actions', () => {
    visit('?from=2.4&to=2.4');
    cy.contains('You chose the same version twice').should('be.visible');
    cy.get('.cip-source').should('not.exist');
    visit('?from=2.3&to=2.4');
    cy.contains('These two versions have the same text').should('be.visible');
    cy.get(`${root} code`)
      .should('have.length', 2)
      .then(($hashes) =>
        expect($hashes[0].textContent).not.to.equal($hashes[1].textContent),
      );
    visit('?from=interim&to=2.4');
    cy.contains('We cannot compare these versions').should('be.visible');
    cy.contains('button', 'Try again').should('be.visible');
    cy.contains('a', 'Open the original').should(
      'have.attr',
      'target',
      '_blank',
    );
    cy.get('.comparison-text').should('not.exist');
  });

  for (const [locale, theme] of [
    ['en', 'light'],
    ['de', 'dark'],
  ]) {
    it(`has no axe violations in ${locale} / ${theme}`, () => {
      cy.viewport(1280, 900);
      cy.visit(`/${locale}${route}${pair}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem(
            '1694.preferences',
            JSON.stringify({ v: 1, theme }),
          );
        },
      });
      cy.get('html')
        .should('have.attr', 'lang', locale)
        .and('have.attr', 'data-theme', theme);
      cy.injectAxe();
      cy.checkA11y(root);
    });
  }
});
