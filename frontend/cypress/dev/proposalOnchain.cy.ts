import 'cypress-axe';
describe('On-chain proposal sections (#384)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', {
      epoch: 400,
      gov_action_lifetime: 6,
    });
    cy.intercept('GET', '**/misc/epochs/first', {
      no: 1,
      start_time: '2022-10-25T00:00:00Z',
    });
  });
  for (const width of [320, 1280])
    for (const theme of ['light', 'dark']) {
      it(`four groups, full identity and named copy at ${width}px in ${theme}`, () => {
        cy.viewport(width, 1000);
        cy.visit('/en/dev/proposal-onchain', {
          onBeforeLoad(win) {
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({ v: 1, theme }),
            );
          },
        });
        cy.injectAxe();
        for (const group of [
          'intersect',
          'amaru',
          'cardano-builder-dao',
          'alphagrowth',
        ]) {
          cy.contains('button', new RegExp(`^${group}$`)).click();
          cy.get('[data-slot="proposal-body"] h2').then(($headings) =>
            expect([...$headings].map((h) => h.textContent)).to.deep.equal([
              'Funding steps',
              'On-chain identity',
              'Governance outcome',
              'Awarded and distributed',
              'Returned to treasury',
            ]),
          );
          cy.get('article[data-proposal-state]').then(($a) =>
            expect($a[0].scrollWidth).to.be.at.most($a[0].clientWidth),
          );
          cy.get('article[data-proposal-state] h1').should(
            'contain.text',
            '₳ Funding for libraries',
          );
          cy.checkA11y('article[data-proposal-state]');
        }
        cy.contains('button', /^intersect$/).click();
        cy.get('#onchainIdentity').should(
          'contain.text',
          'a'.repeat(64) + '#1',
        );
        cy.window().then((win) => {
          Object.defineProperty(win.navigator, 'clipboard', {
            configurable: true,
            value: {
              writeText: (() => {
                const stub = cy.stub().resolves();
                cy.wrap(stub).as('copy');
                return stub;
              })(),
            },
          });
        });
        cy.get<HTMLElement>('[role="tooltip"]')
          .filter(':contains("Copy CIP-129 action id")')
          .invoke('attr', 'id')
          .then((id) => {
            cy.get(`button[aria-labelledby~="${id}"]`)
              .focus()
              .should('have.focus')
              .click();
          });
        cy.get('@copy').should('have.been.calledOnce');
        cy.get('#onchainIdentity').should('contain.text', 'Copied');
      });
    }
});
