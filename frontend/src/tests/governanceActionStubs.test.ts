import { afterEach, expect, test, vi } from 'vitest';
import route from '../../cypress/fixtures/governance-action-route.json';
import cards from '../../cypress/fixtures/governance-action-cards.json';
import list from '../../cypress/fixtures/governance-action-list.json';
import funded from '../../cypress/fixtures/governance-action-work.json';
import { stubPublicActionSentiment } from '../../cypress/support/governanceActionStubs';
import { governanceActionRef } from '@/lib/governanceActionId';

// null is the public network-sentiment schema's explicit no-survey state.
afterEach(() => vi.unstubAllGlobals());

test('public action detail defaults require GET and the exact archive action identifiers', () => {
  const intercept = vi.fn();
  vi.stubGlobal('cy', { intercept });
  vi.stubGlobal('expect', expect);
  const backend = 'http://127.0.0.1:8000';
  stubPublicActionSentiment(backend);
  const records = [
    route.record,
    ...cards.cases.map((c) => c.record),
    list.data[1],
    funded.record,
  ];
  const expectedActions = [
    ...['ab', '0a', '0b', '0c', '0d', '0e', '0f', '02'].map(
      (hash) => `${hash.repeat(32)}#0`,
    ),
    '73e171a4c0730b4b59ecae271ab89f12a9d56360b02920e1f95107dbdc1d6762#2',
  ];
  expect(intercept).toHaveBeenCalledTimes(records.length * 3);
  for (const [index, record] of records.entries()) {
    const action = governanceActionRef(record.id);
    expect(action).toBe(expectedActions[index]);
    expect(intercept.mock.calls[index * 3]).toEqual([
      {
        method: 'GET',
        url: `${backend}/voting-center/actions/${encodeURIComponent(action!)}/network-sentiment`,
      },
      { action, network: null },
    ]);
    expect(intercept.mock.calls[index * 3][0].url).not.toContain('*');

    expect(intercept.mock.calls[index * 3 + 1]).toEqual([
      {
        method: 'GET',
        url: `${backend}/voting-center/actions/${encodeURIComponent(action!)}/survey`,
      },
      { action, drep: null, stakeholder: null, spo: null, committee: null },
    ]);

    const [matcher, handle] = intercept.mock.calls[index * 3 + 2];
    expect(matcher).toEqual({
      method: 'GET',
      url: `${backend}/surveys?*`,
      pathname: '/surveys',
      query: { action: record.id },
    });
    const reply = vi.fn();
    handle({ query: { action: record.id }, reply });
    expect(reply).toHaveBeenCalledExactlyOnceWith({
      data: [],
      next_cursor: null,
    });
    expect(() =>
      handle({ query: { action: record.id, after: 'unexpected' }, reply }),
    ).toThrow();
  }
});
