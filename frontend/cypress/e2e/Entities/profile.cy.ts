import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';
import { headingViolations } from '../../support/headingHierarchy';

const profile = '/en/cardano-treasury-funded-entities/kijani-labs';
const order = [
  'identity',
  'governance-actions',
  'proposals',
  'funds',
  'linked-wallets',
  'dispute',
];
const box = (name: string) =>
  cy
    .get(`[data-entity-section="${name}"]`)
    .then(($section) => $section[0].getBoundingClientRect());

describe('entity profile (#504)', () => {
  for (const width of [375, 1280]) {
    it(`${width} px: one h1, h2 sections in document order, no overflow`, () => {
      cy.viewport(width, 900);
      cy.visit(profile);
      cy.get('main h1')
        .should('have.length', 1)
        .and('have.text', 'Kijani Labs');
      cy.get('[data-entity-section]')
        .should('have.length', order.length)
        .then(($sections) => {
          expect(
            [...$sections].map((s) => s.getAttribute('data-entity-section')),
          ).to.deep.equal(order);
          for (const section of $sections)
            expect(section.querySelector('h2'), section.id).not.to.equal(null);
        });
      cy.document().then((doc) => {
        expect(headingViolations(doc.querySelector('main')!)).to.deep.equal([]);
        expect(doc.documentElement.scrollWidth).to.be.at.most(width);
      });
      if (width === 375) {
        // Below 1024 px the visual order is the document order.
        cy.wrap(order).each((name: string, index: number) => {
          if (index === 0) return;
          box(order[index - 1]).then((previous) =>
            box(name).its('top').should('be.greaterThan', previous.top),
          );
        });
      } else {
        // From 1024 px Identity, Linked wallets and the dispute link form the right column.
        box('governance-actions').then((main) => {
          for (const side of ['identity', 'linked-wallets', 'dispute'])
            box(side)
              .its('left')
              .should('be.greaterThan', main.right - 1);
          for (const left of ['proposals', 'funds'])
            box(left).its('left').should('equal', main.left);
        });
        box('identity').then((identity) =>
          box('linked-wallets')
            .its('top')
            .should('be.greaterThan', identity.bottom - 1),
        );
      }
      cy.injectAxe();
      cy.checkA11y('main', wcagAaScan);
    });
  }

  it('profile to a governance action and back', () => {
    cy.viewport(1280, 900);
    cy.visit(profile);
    cy.get('[data-entity-section="governance-actions"] article')
      .first()
      .within(() => cy.contains('a', 'View the action').click());
    cy.location('pathname').should(
      'match',
      /^\/en\/cardano-governance-actions\/gov_action1/,
    );
    cy.get('main h1').should('contain.text', 'Public governance action');
    cy.go('back');
    cy.location('pathname').should('equal', profile);
    cy.get('main h1').should('have.text', 'Kijani Labs');
  });
});
