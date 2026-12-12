import 'cypress-axe';
import { counts } from '../../src/tests/fixtures/review';
import {
  entitiesPage,
  reviewEntityDetail,
} from '../../src/tests/fixtures/reviewEntities';

const from = reviewEntityDetail.entity;
const into = {
  ...from,
  id: 'other',
  name: 'Ledger Tools Ltd',
  slug: 'ledger-tools-ltd',
  managers: 0,
};
const path = `/en/review/entities/${from.slug}`;
const mergeApi = `**/entity-review/entities/${from.slug}/merge`;
const at = '2026-03-01T10:00:00Z';
const entries = [from, into].map((entity) => ({
  entity,
  status: entity.managers ? 'claimed' : 'unclaimed',
  created: { at, by: 'Public record', change: 'Profile created' },
  actions: reviewEntityDetail.actions,
  proposals: [],
  linksInForce: reviewEntityDetail.linksInForce,
}));

describe('reviewer merge entries (#622)', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/auth/session', { statusCode: 401 });
    cy.intercept('POST', '**/auth/logout', { statusCode: 204 });
  });
  for (const width of [375, 1280])
    it(`${width}px: pick, compare, confirm by keyboard, and open the surviving entry`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', '**/entity-review/queues', { body: counts });
      cy.intercept('GET', `**/entity-review/entities/${from.slug}`, {
        body: reviewEntityDetail,
      });
      cy.intercept('GET', '**/entity-review/entities?*', {
        body: {
          ...entitiesPage,
          data: [
            entitiesPage.data[0],
            { ...entitiesPage.data[0], entity: into },
          ],
        },
      });
      cy.intercept('GET', `${mergeApi}?with=${into.slug}`, {
        body: { entries, proposedToStay: from.slug, blockers: [] },
      }).as('compare');
      cy.intercept('POST', mergeApi, (req) => {
        expect(req.body).to.deep.equal({ into: into.slug });
        req.reply({
          body: { merged: from, into, mergedAt: at, recordId: 'record-1' },
        });
      }).as('merge');
      cy.visit(path);
      cy.contains('a', 'Merge with another entry').click();
      cy.contains('a:visible', into.name).click();
      cy.wait('@compare');
      cy.get('[role=radiogroup] [role=radio]').should('have.length', 2);
      cy.get('[role=radiogroup] article').then(($cards) => {
        const [a, b] = Array.from($cards, (card) =>
          card.getBoundingClientRect(),
        );
        if (width === 375) expect(b.top).to.be.greaterThan(a.bottom);
        else expect(b.top).to.equal(a.top);
      });
      cy.document().its('documentElement.scrollWidth').should('be.lte', width);
      cy.get('[role=radio][aria-checked=true]').focus();
      cy.press(Cypress.Keyboard.Keys.RIGHT);
      cy.get('[role=radiogroup] label')
        .eq(1)
        .should('contain.text', `Stays: ${into.name}`);
      cy.injectAxe();
      cy.checkA11y('main', { includedImpacts: ['critical', 'serious'] });
      cy.screenshot(`review-merge-${width}-compare`);
      cy.contains('button', 'Merge the entries…').click();
      cy.get('[role=dialog] h2').should('be.focused');
      for (let i = 0; i < 6; i++) cy.press(Cypress.Keyboard.Keys.TAB);
      cy.focused().closest('[role=dialog]').should('exist');
      cy.screenshot(`review-merge-${width}-confirm`);
      cy.press(Cypress.Keyboard.Keys.ESC);
      cy.contains('button', 'Merge the entries…').should('be.focused').click();
      cy.get('[role=dialog]').contains('button', 'Merge entries').focus();
      cy.press(Cypress.Keyboard.Keys.SPACE);
      cy.wait('@merge');
      cy.contains('Entries merged').should('be.visible');
      cy.contains('a', `Open ${into.name}`).should(
        'have.attr',
        'href',
        `/en/review/entities/${into.slug}`,
      );
      cy.document().its('documentElement.scrollWidth').should('be.lte', width);
      cy.screenshot(`review-merge-${width}-result`);
    });
});
