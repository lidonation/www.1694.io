import en from '../../messages/en.json';
import fixture from '../fixtures/governance-action-route.json';
import cards from '../fixtures/governance-action-cards.json';
import list from '../fixtures/governance-action-list.json';
import {
  actionBase,
  resetGovernanceFixtures,
  noGovernanceOverflow,
} from '../support/governanceLocales';
const base = `/en${actionBase}`;
for (const width of [375, 1280]) {
  describe(`governance action Weblate context at ${width}px`, () => {
    beforeEach(() => {
      resetGovernanceFixtures(true);
      cy.viewport(width, 1000);
    });
    it('captures the list, no matches, empty, stale and failure', () => {
      cy.weblateVisit(base);
      cy.get('[data-on-chain-list] input[type="search"]').should('be.visible');
      noGovernanceOverflow(width);
      cy.weblate('governance-actions-list-ready');
      cy.weblateVisit(`${base}?q=no-such-action`);
      cy.contains(en.governanceActionList.nothingMatches).should('be.visible');
      cy.weblate('governance-actions-list-no-match');
      for (const [state, control, title] of [
        ['empty', { empty: true }, en.governanceActionList.empty],
        ['stale', { stale: true }, en.governanceActionList.stale],
        ['failed', { status: 503 }, en.governanceActionList.unavailable],
      ] as const) {
        cy.request(
          'POST',
          `${Cypress.expose('backendUrl')}/__action-list-fixture`,
          control,
        );
        cy.weblateVisit(base);
        cy.contains('main', title).should('be.visible');
        cy.weblate(`governance-actions-list-${state}`);
      }
    });
    it('captures detail, Who voted, stale, not found and unavailable', () => {
      cy.weblateVisit(`${base}/${fixture.record.id}`);
      cy.get('[data-action-interactive]').should(
        'have.attr',
        'data-action-interactive',
        'true',
      );
      noGovernanceOverflow(width);
      cy.weblate('governance-actions-detail-ready');
      if (width < 768) {
        cy.contains(
          '[role="combobox"]:visible',
          en.governanceActionVoters.bodyLabel,
        ).click();
        cy.contains(
          '[role="option"]',
          en.governanceActionVoters.body.committee,
        ).click();
      } else
        cy.contains(
          '[role="tab"]',
          en.governanceActionVoters.body.committee,
        ).click();
      cy.weblate('governance-actions-who-voted-committee');
      cy.request(
        'POST',
        `${Cypress.expose('backendUrl')}/__action-page-fixture`,
        { stale: true },
      );
      cy.weblateVisit(`${base}/${fixture.record.id}`);
      cy.contains(en.governanceActionStates.staleDescription).should(
        'be.visible',
      );
      cy.weblate('governance-actions-detail-stale');
      for (const [id, state, title] of [
        [fixture.unknownId, 'not-found', en.governanceActionStates.notFound],
        [
          fixture.unavailableId,
          'failed',
          en.governanceActionStates.unavailable,
        ],
      ]) {
        cy.weblateVisit(`${base}/${id}`, { failOnStatusCode: false });
        cy.get('main h1').should('have.text', title);
        cy.weblate(`governance-actions-detail-${state}`);
      }
    });
    it('captures treasury, mandate, source disclosures and anchor failures', () => {
      for (const name of [
        'enacted',
        'mandate',
        'mismatch',
        'unreachable',
        'milestones',
      ]) {
        const record = cards.cases.find((entry) => entry.name === name)!.record;
        cy.weblateVisit(`${base}/${record.id}`);
        cy.get('[data-action-interactive]').should(
          'have.attr',
          'data-action-interactive',
          'true',
        );
        cy.contains('h2', en.governanceActionCards.identity).should(
          'be.visible',
        );
        noGovernanceOverflow(width);
        cy.weblate(`governance-actions-cards-${name}`);
      }
    });
    it('captures votes, no match, empty and unavailable states', () => {
      const path = `${base}/${fixture.record.id}/votes`;
      for (const [url, state, text] of [
        [path, 'ready', en.governanceActionVotes.excluded],
        [
          `${path}?q=no-such-voter`,
          'no-match',
          en.governanceActionVotes.noMatch,
        ],
        [
          `${path}?q=fixture-failed`,
          'failed',
          en.governanceActionVoters.unavailable,
        ],
        [
          `${base}/${list.data[1].id}/votes`,
          'empty',
          en.governanceActionVotes.noVotes,
        ],
      ]) {
        cy.weblateVisit(url);
        cy.get('[data-action-votes]').should('contain', text);
        noGovernanceOverflow(width);
        cy.weblate(`governance-actions-votes-${state}`);
      }
    });
  });
}
