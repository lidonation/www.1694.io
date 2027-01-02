import { describe, expect, test } from 'vitest';
import {
  countsOnchainRecords,
  editProposalQuery,
  filterValues,
  proposalFilters,
  proposalSorts,
} from '@/lib/proposalToolbar';

describe('proposal toolbar URL contract', () => {
  test('a merged list still reports what its on-chain counted cycle left out', () => {
    const counts = (cycle: string | null, group = 'intersect') =>
      countsOnchainRecords({ group, cycle });
    expect(counts('2025-cardano-budget')).toBe(true);
    expect(counts('cardano-budget-2026,2025-cardano-budget')).toBe(true);
    expect(counts('cardano-budget-2026')).toBe(false);
    expect(counts('2025-cardano-budget', 'amaru')).toBe(false);
    expect(counts(null)).toBe(false);
  });
  test('preserves scope and resets page for a search/filter/sort edit', () => {
    for (const change of [
      { search: 'new name' },
      { track: 'Core,Tools' },
      { sort: 'budget', order: 'asc' },
    ]) {
      const p = editProposalQuery(
        'group=amaru&cycle=round-1&page=9&onchain=linked',
        change,
      );
      expect(p.get('page')).toBe('1');
      expect(p.get('group')).toBe('amaru');
      expect(p.get('cycle')).toBe('round-1');
      expect(p.get('onchain')).toBe('linked');
    }
  });
  test('pager preserves meaningful query and permits only positive pages', () => {
    const p = editProposalQuery(
      'search=hello&track=Core&sort=budget&order=asc',
      {
        page: '3',
      },
    );
    expect(p.get('page')).toBe('3');
    expect(p.get('track')).toBe('Core');
    expect(editProposalQuery('', { page: '-2' }).get('page')).toBe('1');
  });
  test('filters come from the record, with onchain first; poll sorts are conditional', () => {
    const group = {
      filters: [
        {
          key: 'track',
          label: 'Track',
          values: [{ value: 'core', label: 'Core' }],
        },
      ],
      mechanism: { kind: 'committee' },
    };
    expect(
      proposalFilters(group, 'On chain', 'Linked', 'Not linked').map(
        (f) => f.key,
      ),
    ).toEqual(['onchain', 'track']);
    expect(proposalSorts(group)).not.toContain('pollYesShare');
    expect(
      proposalSorts({ ...group, mechanism: { kind: 'drep-poll' } }),
    ).toEqual(expect.arrayContaining(['pollYesShare', 'pollResponses']));
  });
});

test('multi-value filters read as a list, ignoring empty segments', () => {
  expect(filterValues({ track: 'Core,,Tools' }, 'track')).toEqual([
    'Core',
    'Tools',
  ]);
  expect(filterValues({}, 'track')).toEqual([]);
});

test('only the on-chain counted cycle uses on-chain count wording', () => {
  expect(
    countsOnchainRecords({ group: 'intersect', cycle: '2025-cardano-budget' }),
  ).toBe(true);
  expect(countsOnchainRecords({ group: 'intersect', cycle: null })).toBe(false);
  expect(
    countsOnchainRecords({ group: 'amaru', cycle: '2025-cardano-budget' }),
  ).toBe(false);
});
