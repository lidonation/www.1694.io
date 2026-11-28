const fullId = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const results = () => cy.get('main [data-directory-slot="directory-results"]');
const rows = () =>
  results().find('[data-testid^="drep-id-"]').filter(':visible');
const idButton = () =>
  rows().first().find('button[aria-label^="Show full DRep ID"]');
const copyButton = () =>
  rows().first().find('button[aria-label^="Copy DRep ID"]');
const panel = () => cy.get('[role="dialog"]').filter(':visible');

function visit(width: number, theme = 'light', failed = false) {
  cy.viewport(width, 900);
  cy.visit('/en/dreps/list?s=directory-layout-fixture', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
      Object.defineProperty(win.navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: failed
            ? cy.stub().as('clipboard').rejects(new Error('denied'))
            : cy.stub().as('clipboard').resolves(),
        },
      });
    },
  });
  rows().should('have.length', 4);
}

describe('Directory ID controls (#295)', () => {
  for (const width of [375, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: full ID wraps, is selectable and stays inside the viewport`, () => {
        visit(width, theme);
        idButton().click();
        panel().should('contain.text', 'Full DRep ID (CIP-129)');
        panel()
          .find('p[dir="ltr"]')
          .should('have.text', fullId)
          .then(($id) => {
            const element = $id[0];
            const win = element.ownerDocument.defaultView!;
            const box = element.getBoundingClientRect();
            expect(box.left).to.be.at.least(0);
            expect(box.right).to.be.at.most(width);
            expect(element.scrollWidth).to.be.at.most(element.clientWidth + 1);
            expect(win.getComputedStyle(element).userSelect).to.eq('text');
            if (width === 375) expect(box.height).to.be.closeTo(40, 1);
            const selection = win.getSelection()!;
            const range = element.ownerDocument.createRange();
            range.selectNodeContents(element);
            selection.removeAllRanges();
            selection.addRange(range);
            expect(selection.toString()).to.eq(fullId);
          });
        panel().then(($panel) => {
          const box = $panel[0].getBoundingClientRect();
          expect(box.left).to.be.at.least(0);
          expect(box.right).to.be.at.most(width);
        });
        rows()
          .filter('[data-testid*="drep_always_"]')
          .find('button[aria-label*="DRep ID"]')
          .should('not.exist');
        cy.screenshot(`directory-id-${width}-${theme}`);
        cy.focused().type('{esc}');
        cy.get('[role="dialog"]').should('not.exist');
        idButton().should('have.focus');
      });
    }
  }

  it('confirms copying on its row for two seconds, without a global toast', () => {
    visit(1280);
    copyButton().click();
    cy.get('@clipboard').should('have.been.calledWith', fullId);
    rows().first().contains('Copied').should('be.visible');
    rows()
      .last()
      .find('button[aria-label^="Copy DRep ID"]')
      .should('be.enabled');
    rows()
      .first()
      .find('[role="status"]')
      .should('contain.text', 'Copied DRep ID');
    cy.get('[role="alert"]').should('not.exist');
    copyButton().should('be.visible').and('not.have.attr', 'aria-disabled');
  });

  it('recovers from clipboard refusal and can copy from the full-ID panel', () => {
    visit(375, 'light', true);
    copyButton().click();
    panel().find('p').should('have.text', fullId);
    cy.window().then((win) => {
      Object.defineProperty(win.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: cy.stub().as('clipboardRetry').resolves() },
      });
    });
    panel().contains('button', 'Copy DRep ID').click();
    panel().contains('Copied').should('be.visible');
    cy.get('@clipboardRetry').should('have.been.calledOnce');
  });

  it('returns focus on an inert outside press, keeps a pressed control focused, and lets Tab leave', () => {
    visit(1280);
    rows().first().find('a').focus();
    cy.press(Cypress.Keyboard.Keys.TAB);
    idButton().should('have.focus').and('have.attr', 'aria-expanded', 'false');
    idButton().click();
    panel().should('have.focus');
    cy.get('main h1').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    idButton().should('have.focus');
    idButton().click();
    panel().should('have.focus');
    cy.get('main input[type="search"]').filter(':visible').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('main input[type="search"]').filter(':visible').should('have.focus');
    idButton().click();
    panel().should('have.focus');
    cy.press(Cypress.Keyboard.Keys.TAB);
    panel().contains('button', 'Copy DRep ID').should('have.focus');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('[role="dialog"]').should('not.exist');
    idButton().should('not.have.focus');
  });
});

export {};
