import 'cypress-axe';

const route = '/en/learn/cardano-governance-constitution';

describe('Constitution reader', () => {
  it('fits a 320px viewport and links the mobile contents to the document', () => {
    cy.viewport(320, 900);
    cy.visit(route);
    cy.get('.constitution-reader h1').should('have.length', 1);
    cy.get('.constitution-reader [lang=en] h3#article-i').should('be.visible');
    cy.get('nav[aria-label="On this page"] button').click();
    cy.get(
      'nav[aria-label="On this page"] a[href="#article-i"]:visible',
    ).click();
    cy.location('hash').should('equal', '#article-i');
    cy.get(
      'nav[aria-label="On this page"] a[href="#article-i"]:visible',
    ).should('have.attr', 'aria-current', 'location');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(320),
    );
  });

  it('uses a sticky side card at 1536px and retains the canonical on older views', () => {
    cy.viewport(1536, 900);
    cy.visit(`${route}?version=2.3`);
    cy.contains('This version was not ratified').should('be.visible');
    cy.get('link[rel=canonical]')
      .should('have.attr', 'href')
      .and('match', new RegExp(`${route}$`));
    cy.get('.constitution-reader h1').should('have.length', 1);
    cy.get('.constitution-card')
      .should('have.css', 'position', 'sticky')
      .then(([$card]) => {
        const card = $card.getBoundingClientRect();
        cy.get('.constitution-reader .cip-body').then(([$body]) => {
          expect(card.left).to.be.greaterThan(
            $body.getBoundingClientRect().right,
          );
          expect(card.width).to.be.closeTo(296, 1);
          expect($body.getBoundingClientRect().width).to.be.closeTo(720, 1);
        });
      });
  });

  it('chooses versions from the keyboard in Version history and keeps the page in its width', () => {
    const from = '#version-history ~ [role=group] [role=combobox]:first';
    const compare = () =>
      cy.contains('#version-history ~ [role=group] a', /^Compare$/);
    cy.viewport(320, 900);
    cy.visit(route);
    cy.get(from)
      .scrollIntoView()
      .should('contain.text', 'Cardano Constitution 1 (v1.0)')
      .and('have.attr', 'aria-haspopup', 'listbox')
      .and('have.attr', 'aria-expanded', 'false');
    compare().should('have.attr', 'href', `${route}?from=1.0&to=2.4`);
    cy.contains('button', 'Swap').click();
    compare().should('have.attr', 'href', `${route}?from=2.4&to=1.0`);
    cy.contains('button', 'Swap').click();
    compare().should('have.attr', 'href', `${route}?from=1.0&to=2.4`);
    cy.get(from).focus();
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.get(from).should('have.attr', 'aria-expanded', 'true');
    cy.get('[role=listbox] [role=option][aria-selected=true]')
      .should('contain.text', 'Cardano Constitution 1 (v1.0)')
      .and('have.focus');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(320),
    );
    cy.injectAxe();
    cy.checkA11y('#version-history ~ [role=group]');
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.focused().should('contain.text', 'Interim Constitution');
    // cy.press cannot send Enter or Escape in Electron; the option handles these keydowns itself.
    cy.focused().type('{enter}');
    cy.get(from).should('have.attr', 'aria-expanded', 'false');
    cy.get('[role=listbox]').should('not.be.visible');
    cy.get(from)
      .should('have.focus')
      .and('contain.text', 'Interim Constitution');
    compare().should('have.attr', 'href', `${route}?from=interim&to=2.4`);
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.get('[role=listbox]').should('be.visible');
    cy.focused().type('{esc}');
    cy.get(from).should('have.attr', 'aria-expanded', 'false');
    cy.get('[role=listbox]').should('not.be.visible');
    cy.get(from)
      .should('have.focus')
      .and('contain.text', 'Interim Constitution');
    cy.get('.constitution-history-links a:visible').each(($link) =>
      expect($link[0].getBoundingClientRect().height).to.be.at.least(44),
    );
  });

  it('puts the guardrail cards side by side from 768px', () => {
    const tops = (doc: Document) =>
      [
        'Checked by the script',
        'Left to voters and the Constitutional Committee',
      ].map((name) =>
        [...doc.querySelectorAll('section[aria-labelledby=guardrails] h3')]
          .find((heading) => heading.textContent === name)!
          .getBoundingClientRect(),
      );
    cy.viewport(768, 900);
    cy.visit(route);
    cy.contains('h3', 'Checked by the script').scrollIntoView();
    cy.document().should((doc) => {
      const [checked, judged] = tops(doc);
      expect(judged.top).to.be.closeTo(checked.top, 1);
      expect(judged.left).to.be.greaterThan(checked.right);
    });
    cy.viewport(767, 900);
    cy.document().should((doc) => {
      const [checked, judged] = tops(doc);
      expect(judged.top).to.be.greaterThan(checked.bottom);
    });
  });

  for (const [locale, width, title] of [
    ['de', 375, 'Cardano-Verfassung'],
    ['ja', 1280, 'Cardano憲法'],
    ['zh', 1280, 'Cardano 宪法'],
  ] as const) {
    it(`fits the ${locale} Constitution reader and comparison at ${width}px`, () => {
      cy.viewport(width, 900);
      const localeRoute = route.replace('/en/', `/${locale}/`);
      cy.visit(localeRoute);
      cy.get('.constitution-reader h1').should('have.text', title);
      if (locale !== 'de') {
        cy.get('.constitution-reader h1').should(($heading) => {
          const range = $heading[0].ownerDocument.createRange();
          range.selectNodeContents($heading[0]);
          const lines = new Set(
            Array.from(range.getClientRects(), ({ top }) => Math.round(top)),
          );
          expect(lines.size).to.equal(1);
        });
      }
      cy.get('.constitution-reader [lang=en] h3#article-i').should(
        'be.visible',
      );
      cy.document().its('documentElement.scrollWidth').should('be.lte', width);
      cy.visit(`${localeRoute}?from=1.0&to=2.4`);
      cy.get('ins .sr-only').first().should('have.attr', 'lang', locale);
      cy.get('del .sr-only').first().should('have.attr', 'lang', locale);
      cy.get('ins .sr-only').first().should('not.have.text', 'Added: ');
      cy.get('del .sr-only').first().should('not.have.text', 'Removed: ');
      cy.document().its('documentElement.scrollWidth').should('be.lte', width);
    });
  }
});
