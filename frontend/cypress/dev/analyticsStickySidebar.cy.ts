import metrics from '../fixtures/governance-outlook.json';
import treasury from '../fixtures/treasury-analytics.json';
import dreps from '../fixtures/drep-analytics.json';
import delegation from '../fixtures/delegation-analytics.json';
import actions from '../fixtures/governance-actions-analytics.json';
import bodies from '../fixtures/voting-bodies-analytics.json';

describe('Analytics sidebar', () => {
  beforeEach(() => {
    cy.viewport(1600, 600);
    cy.intercept('GET', '**/dreps/epochs/latest/parameters', { epoch: 671 });
    cy.intercept('GET', '**/misc/epochs/first', { epoch: 209 });
    cy.intercept('GET', '**/misc/metrics', {
      ...metrics,
      epoch: 671,
      chainEpoch: 671,
      updatedAt: new Date().toISOString(),
    });
    cy.intercept('GET', '**/api/analytics/treasury?*', treasury);
    cy.intercept('GET', '**/api/analytics/dreps?*', dreps);
    cy.intercept('GET', '**/api/analytics/delegation?*', delegation);
    const freshActions = structuredClone(actions);
    freshActions.network = 'preview';
    freshActions.actions.source.readAt = new Date().toISOString();
    freshActions.depositsLocked.source.readAt = new Date().toISOString();
    cy.intercept('GET', '**/api/analytics/governance-actions?*', freshActions);
    cy.intercept('GET', '**/api/analytics/voting-bodies?*', bodies);
  });

  it('smoothly follows a section link and retains its anchor', () => {
    cy.visit('/en/analytics?from=599&to=671');
    cy.get('[data-chart-card]').should('exist');
    cy.get('html').should('have.css', 'scroll-behavior', 'smooth');
    cy.get('aside a[href="#treasury-withdrawals"]').click();
    cy.location('hash').should('equal', '#treasury-withdrawals');
    cy.get('#treasury-withdrawals').should(($section) => {
      expect($section[0].getBoundingClientRect().top).to.be.closeTo(96, 2);
    });
  });

  for (const tab of [
    '',
    '/dreps',
    '/delegation',
    '/governance-actions',
    '/voting-bodies',
  ]) {
    it(`keeps the ${tab || 'treasury'} sidebar in view while scrolling`, () => {
      cy.visit(`/en/analytics${tab}?from=599&to=671`);
      cy.get('[data-chart-card]').should('exist');
      cy.get('aside').contains('On this tab').should('be.visible');
      cy.scrollTo(0, 1000);
      cy.get('aside')
        .contains('On this tab')
        .closest('aside')
        .should(($aside) => {
          const aside = $aside[0];
          expect(getComputedStyle(aside).position).to.equal('sticky');
          expect(aside.getBoundingClientRect().top).to.be.closeTo(24, 1);
          expect(aside.getBoundingClientRect().bottom).to.be.at.most(600);
        });
      cy.scrollTo(0, 1300);
      cy.get('aside')
        .contains('On this tab')
        .closest('aside')
        .should(($aside) => {
          expect($aside[0].getBoundingClientRect().top).to.be.closeTo(24, 1);
        });
      cy.get('aside')
        .contains('About these figures')
        .scrollIntoView()
        .should('be.visible');
    });
  }
});
