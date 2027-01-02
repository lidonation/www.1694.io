import { describe, expect, it } from 'vitest';
import { filterProjects } from './tracked-projects';
import {
  type ListedProject,
  listProjectsSchema,
  PROJECT_SORTS,
  type ProjectTotal,
} from './tracked-projects.contract';

const total = (unit: string, setAside: number, paid: number): ProjectTotal => ({
  unit,
  setAside: String(setAside),
  paid: String(paid),
  scheduled: '0',
  paused: '0',
  cancelled: '0',
});
const row = (
  title: string,
  more: Partial<ListedProject> = {},
  figures: Partial<ListedProject['figures']> = {},
): ListedProject => ({
  key: `9e65e4ed:${title}`,
  projectId: `ID-${title}`,
  title,
  contract: { key: '9e65e4ed', instanceId: '9e65e4ed', name: null },
  vendor: null,
  kindOfWork: null,
  reading: { state: 'current', readAt: null, block: null },
  reason: null,
  approved: null,
  approvalReason: null,
  figures: {
    paysIn: ['ADA'],
    totals: [total('ADA', 5, 5)],
    dates: { first: null, next: null, last: null },
    ...figures,
    milestones: {
      paid: 0,
      scheduled: 0,
      ready: 0,
      paused: 0,
      cancelled: 0,
      replaced: 0,
      ...figures.milestones,
    },
  },
  ...more,
});
const milestones = (counts: object) => ({
  milestones: counts as ListedProject['figures']['milestones'],
});
const next = (date: string) => ({
  dates: { first: date, next: date, last: date },
});

const rows = [
  row(
    'Delta',
    { approved: { epoch: 2, date: null }, kindOfWork: 'research' },
    {
      totals: [total('ADA', 900, 10)],
      ...next('2026-03-01T00:00:00.000Z'),
      ...milestones({ paused: 2, scheduled: 1, ready: 1 }),
    },
  ),
  row(
    'Alpha',
    {
      approved: { epoch: 2, date: null },
      vendor: { slug: 'five', name: 'Five Binaries' },
    },
    {
      totals: [total('ADA', 1000, 9)],
      ...next('2026-02-01T00:00:00.000Z'),
      ...milestones({ cancelled: 1, scheduled: 1 }),
    },
  ),
  row(
    'Coin',
    {
      approved: { epoch: 3, date: null },
      contract: { key: '51486a2f', instanceId: '51486a2f', name: null },
    },
    {
      paysIn: ['USDCx'],
      totals: [total('USDCx', 70, 7), total('ADA', 9999, 9999)],
    },
  ),
  row('Broken', { figures: null }),
];
const titles = (query: Record<string, string> = {}) => {
  const { vendor, ...filters } = listProjectsSchema.parse(query);
  return filterProjects(rows, { ...filters, vendor: vendor ?? null }).map(
    ({ title }) => title,
  );
};

describe('the list of treasury projects (#942)', () => {
  it('starts with the newest approval, and equal ones go by title', () => {
    expect(titles()).toEqual(['Coin', 'Alpha', 'Delta', 'Broken']);
    expect(titles({ dir: 'asc' })).toEqual([
      'Alpha',
      'Delta',
      'Coin',
      'Broken',
    ]);
  });

  it.each([
    ['name', ['Alpha', 'Broken', 'Coin', 'Delta'], []],
    ['set-aside', ['Delta', 'Alpha'], ['Broken', 'Coin']],
    ['paid', ['Alpha', 'Delta'], ['Broken', 'Coin']],
    ['next-claim', ['Alpha', 'Delta'], ['Broken', 'Coin']],
    ['paused', ['Alpha', 'Coin', 'Delta'], ['Broken']],
    ['cancelled', ['Coin', 'Delta', 'Alpha'], ['Broken']],
  ])(
    'sorts by %s both ways, with missing values last',
    (sort, ascending, missing) => {
      expect(titles({ sort, dir: 'asc' })).toEqual([...ascending, ...missing]);
      const down = titles({ sort, dir: 'desc' });
      expect(down.slice(ascending.length)).toEqual(missing);
      expect(down[0]).toBe(ascending.at(-1));
    },
  );

  it('sorts amounts by one currency, without the ada beside a stablecoin', () => {
    expect(titles({ sort: 'set-aside', currency: 'USDCx' })).toEqual([
      'Coin',
      'Alpha',
      'Broken',
      'Delta',
    ]);
  });

  it.each([
    [{ q: ' binaries ' }, ['Alpha']],
    [{ q: 'id-del' }, ['Delta']],
    [{ kind: 'research' }, ['Delta']],
    [{ kind: 'unreviewed' }, ['Coin', 'Alpha', 'Broken']],
    [{ vendor: 'five' }, ['Alpha']],
    [{ vendor: 'unknown' }, ['Coin', 'Delta', 'Broken']],
    [{ contract: '51486a2f' }, ['Coin']],
    [{ state: 'scheduled' }, ['Alpha', 'Delta']],
    [{ state: 'ready' }, ['Delta']],
    [{ state: 'cancelled' }, ['Alpha']],
  ])('filters by %o', (query, expected) => {
    expect(titles(query as Record<string, string>)).toEqual(expected);
  });

  it('has no order by quality', () => {
    expect(PROJECT_SORTS.join()).not.toMatch(/best|worst|score|rank/);
  });
});
