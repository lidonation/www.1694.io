import { governanceActionRef } from '../../src/lib/governanceActionId';
import route from '../fixtures/governance-action-route.json';
import cards from '../fixtures/governance-action-cards.json';
import list from '../fixtures/governance-action-list.json';
import funded from '../fixtures/governance-action-work.json';

// Public action details may be reached from list, entity and votes journeys.
// Only these archive records have a deterministic no-survey answer.
export function stubPublicActionSentiment(backend: string) {
  for (const { id } of [
    route.record,
    ...cards.cases.map((c) => c.record),
    list.data[1], // Who voted empty-state action.
    funded.record,
  ]) {
    const action = governanceActionRef(id);
    if (!action) throw new Error(`Invalid archive action fixture: ${id}`);
    cy.intercept(
      {
        method: 'GET',
        url: `${backend}/voting-center/actions/${encodeURIComponent(action)}/network-sentiment`,
      },
      { action, network: null },
    );
    // Open actions also ask which survey each role answers; here, none.
    cy.intercept(
      {
        method: 'GET',
        url: `${backend}/voting-center/actions/${encodeURIComponent(action)}/survey`,
      },
      { action, drep: null, stakeholder: null, spo: null, committee: null },
    );
    cy.intercept(
      {
        method: 'GET',
        url: `${backend}/surveys?*`,
        pathname: '/surveys',
        query: { action: id },
      },
      (request) => {
        expect(request.query).to.deep.equal({ action: id });
        request.reply({ data: [], next_cursor: null });
      },
    );
  }
}
