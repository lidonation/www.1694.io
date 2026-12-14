import { afterEach, expect, test, vi } from 'vitest';
import route from '../../cypress/fixtures/governance-action-route.json';
import cards from '../../cypress/fixtures/governance-action-cards.json';
import list from '../../cypress/fixtures/governance-action-list.json';
import { stubPublicActionSentiment } from '../../cypress/support/governanceActionStubs';
import { governanceActionRef } from '@/lib/governanceActionId';

// null is the public network-sentiment schema's explicit no-survey state.
afterEach(() => vi.unstubAllGlobals());

test('public sentiment defaults require GET and the exact encoded archive action ref', () => {
  const intercept = vi.fn();
  vi.stubGlobal('cy', { intercept });
  const backend = 'http://127.0.0.1:8000';
  stubPublicActionSentiment(backend);
  const records = [
    route.record,
    ...cards.cases.map((c) => c.record),
    list.data[1],
  ];
  const expectedActions = ['ab', '0a', '0b', '0c', '0d', '0e', '0f', '02'].map(
    (hash) => `${hash.repeat(32)}#0`,
  );
  expect(intercept).toHaveBeenCalledTimes(records.length);
  for (const [index, record] of records.entries()) {
    const action = governanceActionRef(record.id);
    expect(action).toBe(expectedActions[index]);
    expect(intercept.mock.calls[index]).toEqual([
      {
        method: 'GET',
        url: `${backend}/voting-center/actions/${encodeURIComponent(action!)}/network-sentiment`,
      },
      { action, network: null },
    ]);
    expect(intercept.mock.calls[index][0].url).not.toContain('*');
  }
});
