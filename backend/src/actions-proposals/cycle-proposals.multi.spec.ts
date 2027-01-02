import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue-v2.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';
import { CycleProposalsService } from './cycle-proposals.service';
import { proposalListSchema } from './proposal-list.contract';

const group = catalogue.groups[0];
const template = proposalListSchema.parse(lists[0].proposalList);

function cycleOf(slug: string, rows: number[], state = 'closed') {
  return {
    ...structuredClone(catalogue.cycles[0]),
    slug,
    label: `Label ${slug}`,
    state,
    proposalList: {
      ...structuredClone(template),
      readAt: `2026-11-1${rows[0]}`,
      rows: rows.map((index) => structuredClone(template.rows[index])),
    },
  };
}

function setup(upstream?: object) {
  const cycles = [cycleOf('one', [0, 1]), cycleOf('two', [2, 3, 4], 'open')];
  const service = new CycleProposalsService(
    {
      findAll: vi.fn(() =>
        Promise.resolve([{ ...group, cycles, defaultCycle: 'two' }]),
      ),
      findCycle: vi.fn((_: string, slug: string) =>
        Promise.resolve({ group, cycle: cycles.find((c) => c.slug === slug) }),
      ),
    } as never,
    undefined,
    upstream as never,
  );
  return { cycles, service };
}

describe('several cycles in one list', () => {
  it('merges the rows, the totals and the scope', async () => {
    const { service } = setup();
    const result = await service.findAll({ cycle: 'one,two' });
    expect(result).toMatchObject({
      cycle: 'one,two',
      cycleLabel: 'Label one, Label two',
      corrections: {},
      total: 5,
      readAt: '2026-11-10',
      recordState: 'imported',
      cardContext: { cycleState: null },
      cycles: [
        { slug: 'one', label: 'Label one', state: 'closed' },
        { slug: 'two', label: 'Label two', state: 'open' },
      ],
    });
    expect(result.data.map((row) => row.cycle).sort()).toEqual([
      'one',
      'one',
      'two',
      'two',
      'two',
    ]);
    const single = await Promise.all(
      ['one', 'two'].map((cycle) => service.findAll({ cycle })),
    );
    expect(result.cycleTotals.onchain).toBe(
      single[0].cycleTotals.onchain + single[1].cycleTotals.onchain,
    );
  });

  it('sorts and searches across the cycles', async () => {
    const { service, cycles } = setup();
    const titles = cycles
      .flatMap((cycle) => cycle.proposalList.rows.map((row) => row.title))
      .sort((a, b) => a.localeCompare(b, 'en'));
    const sorted = await service.findAll({
      cycle: 'one,two',
      sort: 'alphabetical',
      order: 'asc',
    });
    expect(sorted.data.map((row) => row.title)).toEqual(titles);
    const found = await service.findAll({
      cycle: 'one,two',
      search: cycles[1].proposalList.rows[0].title,
    });
    expect(found.data.map((row) => row.cycle)).toEqual(['two']);
  });

  it('drops unknown and repeated cycles, and names the unknown ones', async () => {
    const { service } = setup();
    expect(
      await service.findAll({ cycle: 'one,missing,one,two' }),
    ).toMatchObject({
      cycle: 'one,two',
      total: 5,
      corrections: { cycle: 'missing' },
    });
    expect(await service.findAll({ cycle: 'missing,gone' })).toMatchObject({
      cycle: 'two',
      corrections: { cycle: 'missing, gone' },
    });
  });

  it('leaves out the rows of a cycle that does not have an active filter', async () => {
    const source = { last_success_at: new Date(), frozen_at: null };
    const { service } = setup({
      read: (_: string, cycle: { slug: string }, rows: { filters: object }[]) =>
        Promise.resolve(
          cycle.slug === 'one'
            ? {
                source,
                skipped: 0,
                rows: rows.map((row) => ({
                  ...row,
                  filters: { ...row.filters, pillar: ['Growth'] },
                })),
              }
            : { source: null, skipped: 0, rows },
        ),
    });
    expect(
      await service.findAll({ cycle: 'one,two', pillar: 'Growth' }),
    ).toMatchObject({ total: 2, droppedFilters: [] });
    expect(
      await service.findAll({ cycle: 'one,two', unheard: 'x' }),
    ).toMatchObject({ total: 5, droppedFilters: ['unheard'] });
  });

  it('gives a synced total only when every cycle is synced', async () => {
    const synced = { last_success_at: new Date(), frozen_at: null };
    const totalsOf = async (unsynced?: string) => {
      const { service } = setup({
        read: (_: string, cycle: { slug: string }, rows: object[]) =>
          Promise.resolve({
            source: cycle.slug === unsynced ? null : synced,
            skipped: 2,
            rows: rows.map((row) => ({ ...row, action: null, upstream: {} })),
          }),
      });
      return (await service.findAll({ cycle: 'one,two' })).cycleTotals;
    };
    expect(await totalsOf()).toEqual({
      onchain: 0,
      offchainOnly: 5,
      submittedNotImported: { availability: 'measured', value: 4 },
    });
    expect(await totalsOf('two')).not.toHaveProperty('offchainOnly');
  });

  it('downloads every cycle, each row with its own', async () => {
    const { service } = setup();
    const { csv, filename } = await service.download({ cycle: 'one,two' });
    expect(filename).toBe('proposals-intersect-2-cycles.csv');
    expect(csv.match(/"intersect","one",/g)).toHaveLength(2);
    expect(csv.match(/"intersect","two",/g)).toHaveLength(3);
  });

  it('fails as a whole when one cycle was not imported', async () => {
    const { service, cycles } = setup();
    delete cycles[0].proposalList;
    await expect(service.findAll({ cycle: 'one,two' })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('keeps select() to one cycle, for the public API', async () => {
    const { service } = setup();
    const { scope } = await service.select({ cycle: 'one,two' });
    expect(scope.corrections).toEqual({ cycle: 'one,two' });
  });
});
