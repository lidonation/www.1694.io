export {};

const fixture = '[data-footer-fixture]';
const actions = [
  'Für die Prüfung von KI-Übersetzungen anmelden',
  'An 1694.io spenden',
  'Ein Problem melden oder eine Funktion vorschlagen',
];

function visit(theme: 'dark' | 'light') {
  cy.visit('/de/dev/footer-contributions', {
    onBeforeLoad(win) {
      win.localStorage.setItem(
        '1694.preferences',
        JSON.stringify({ v: 1, theme }),
      );
    },
  });
  cy.get('html').should('have.attr', 'data-theme', theme);
  cy.get(fixture).should('have.attr', 'data-hydrated', 'true');
}

function checkLayout(columns: 1 | 3) {
  cy.get(`${fixture} article`).should(($cards) => {
    expect($cards).to.have.length(3);
    const cards = [...$cards].map((card) => card.getBoundingClientRect());
    const buttons = [...$cards].map((card) => card.querySelector('button')!);
    expect(buttons.map((button) => button.textContent)).to.deep.equal(actions);
    for (const [index, button] of buttons.entries()) {
      const card = $cards[index];
      expect(card.scrollWidth).to.be.at.most(card.clientWidth);
      expect(button.scrollWidth).to.be.at.most(button.clientWidth);
      expect(button.scrollHeight).to.be.at.most(button.clientHeight);
    }
    if (columns === 3) {
      for (const [index, card] of cards.entries()) {
        expect(card.width).to.be.closeTo(cards[0].width, 1);
        expect(card.top).to.equal(cards[0].top);
        expect(buttons[index].getBoundingClientRect().bottom).to.be.closeTo(
          buttons[0].getBoundingClientRect().bottom,
          1,
        );
      }
    } else {
      expect(cards[0].bottom).to.be.lessThan(cards[1].top);
      expect(cards[1].bottom).to.be.lessThan(cards[2].top);
    }
  });
}

describe('shared footer contribution cards', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const width of [320, 375, 1280, 1536]) {
      it(`fits long German labels at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        visit(theme);
        checkLayout(width < 1024 ? 1 : 3);
        cy.get(`${fixture} article:first-child dt`)
          .should('have.length', 3)
          .then(([, first, second]) => {
            const left = first.getBoundingClientRect();
            const right = second.getBoundingClientRect();
            expect(right.top).to.be.closeTo(left.top, 1);
            expect(right.left).to.be.greaterThan(left.left);
          });
        cy.get('footer')
          .should('have.length', 1)
          .and('have.attr', 'data-theme', 'dark');
      });
    }
  }

  it('reflows with 200% CSS zoom at the effective viewport width', () => {
    cy.viewport(640, 960);
    visit('light');
    cy.get(fixture).then(($fixture) => {
      $fixture[0].style.zoom = '2';
    });
    checkLayout(1);
  });

  it('opens each named dialog and restores focus when dismissed', () => {
    cy.viewport(1280, 900);
    visit('dark');
    for (const action of actions) {
      cy.contains(`${fixture} button`, action).click();
      cy.get('[role="dialog"]')
        .filter(':visible')
        .should('contain.text', action)
        .find('button')
        .click();
      cy.focused().should('have.text', action);
    }
  });
});
