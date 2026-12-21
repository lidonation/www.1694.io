import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OG_BACKFILL_SPACING_MS,
  enqueueOgBackfill,
  parseOgBackfillArgs,
  planOgBackfill,
} from './og-backfill';
import { defineOgType } from './og-type';
import { OG_TYPE_DEFINITIONS } from './types';
import { OG_RENDER_JOB, ogRenderJobId, type OgRenderQueue } from './queue';

const type = (name: string, backfillIds?: () => Promise<string[]>) =>
  defineOgType<{ id: string }>({
    type: name,
    load: async (id) => ({ id }),
    hashInput: (data) => data,
    cadence: {},
    backfillIds,
    render: () => ({ type: 'div', props: {} }),
  });

const stored =
  (rows: Record<string, string[]>) =>
  async (name: string): Promise<string[]> =>
    rows[name] ?? [];

describe('planOgBackfill', () => {
  it('lists every public object plus every stored image, once each', async () => {
    const plan = await planOgBackfill(
      [type('drep', async () => ['a', 'b']), type('voter')],
      stored({ drep: ['b', 'c'], voter: ['stake1'] }),
    );
    expect(plan).toEqual([
      { type: 'drep', ids: ['a', 'b', 'c'] },
      { type: 'voter', ids: ['stake1'] },
    ]);
  });

  it('keeps going when one type cannot be listed, and reports it', async () => {
    const plan = await planOgBackfill(
      [
        type('drep', () =>
          Promise.reject(new Error('GET /dreps answered 503')),
        ),
        type('note', async () => ['7']),
      ],
      stored({ drep: ['a'] }),
    );
    expect(plan).toEqual([
      { type: 'drep', ids: [], error: 'GET /dreps answered 503' },
      { type: 'note', ids: ['7'] },
    ]);
  });

  it('limits the plan to the named types and rejects unknown names', async () => {
    const types = [
      type('drep', async () => ['a']),
      type('note', async () => ['7']),
    ];
    await expect(planOgBackfill(types, stored({}), ['note'])).resolves.toEqual([
      { type: 'note', ids: ['7'] },
    ]);
    await expect(planOgBackfill(types, stored({}), ['nope'])).rejects.toThrow(
      'Unknown OG type: nope',
    );
  });
});

describe('enqueueOgBackfill', () => {
  it('spaces renders evenly across types as backfill jobs', async () => {
    const add = vi.fn<OgRenderQueue['add']>().mockResolvedValue(undefined);
    const report = await enqueueOgBackfill(
      { add },
      [
        { type: 'drep', ids: ['a', 'b'] },
        { type: 'note', ids: ['7'] },
      ],
      { spacingMs: 500 },
    );
    expect(
      add.mock.calls.map(([name, data, opts]) => [
        name,
        data,
        opts.delay,
        opts.deduplication.id,
      ]),
    ).toEqual([
      [
        OG_RENDER_JOB,
        { type: 'drep', id: 'a', source: 'backfill' },
        0,
        ogRenderJobId('drep', 'a', 'backfill'),
      ],
      [
        OG_RENDER_JOB,
        { type: 'drep', id: 'b', source: 'backfill' },
        500,
        ogRenderJobId('drep', 'b', 'backfill'),
      ],
      [
        OG_RENDER_JOB,
        { type: 'note', id: '7', source: 'backfill' },
        1000,
        ogRenderJobId('note', '7', 'backfill'),
      ],
    ]);
    expect(report).toEqual({ queued: 3, lastDelayMs: 1000 });
  });

  it('never shares a dedupe key with the scheduled sweep or change events', () => {
    // A backfill job can sit delayed for hours; sharing the sweep key would
    // drop every scheduled sweep of that object until it runs.
    const backfill = ogRenderJobId('drep', 'a', 'backfill');
    expect(backfill).not.toBe(ogRenderJobId('drep', 'a', 'sweep'));
    expect(backfill).not.toBe(ogRenderJobId('drep', 'a', 'event'));
  });

  it('queues nothing for an empty plan', async () => {
    const add = vi.fn();
    await expect(
      enqueueOgBackfill({ add }, [], { spacingMs: 500 }),
    ).resolves.toEqual({
      queued: 0,
      lastDelayMs: 0,
    });
    expect(add).not.toHaveBeenCalled();
  });
});

describe('parseOgBackfillArgs', () => {
  it('defaults to every type, the default spacing and a real run', () => {
    expect(parseOgBackfillArgs([])).toEqual({
      types: undefined,
      spacingMs: DEFAULT_OG_BACKFILL_SPACING_MS,
      dryRun: false,
    });
  });

  it('reads types, a spacing and a dry run', () => {
    expect(
      parseOgBackfillArgs(['--dry-run', '--spacing-ms=250', 'drep', 'note']),
    ).toEqual({ types: ['drep', 'note'], spacingMs: 250, dryRun: true });
  });

  it.each([
    '--spacing-ms=',
    '--spacing-ms=-1',
    '--spacing-ms=1.5',
    '--spacing-ms=999999999',
    '--force',
    'Drep',
  ])('rejects %s', (arg) => {
    expect(() => parseOgBackfillArgs([arg])).toThrow();
  });
});

describe('registered types', () => {
  it('list every public object for the backfill, except voters rendered on demand', () => {
    const missing = OG_TYPE_DEFINITIONS.filter(
      (definition) => !definition.backfillIds,
    ).map((definition) => definition.type);
    expect(missing).toEqual(['voter']);
  });
});
