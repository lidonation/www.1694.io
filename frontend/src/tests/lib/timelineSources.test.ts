import { describe, expect, test } from 'vitest';
import {
  gapToFill,
  joinSourcePages,
  mergeSourcePages,
  type SourceResults,
} from '@/lib/timelineSources';
import type { DRepTimelinePage } from '../../../types/drep-timeline';

const at = (epoch: number, second = 0) =>
  new Date(
    Date.UTC(2026, 0, 1) + epoch * 86_400_000 + second * 1000,
  ).toISOString();
const entry = (id: string, epoch: number, second: number, origin: string) => ({
  id,
  origin,
  epochNo: epoch,
  timestamp: at(epoch, second),
});
function page(
  first: number,
  last: number,
  items: ReturnType<typeof entry>[],
  extra: Partial<DRepTimelinePage> = {},
): DRepTimelinePage {
  const epochs = [];
  for (let epoch = first; epoch >= last; epoch--)
    epochs.push({
      epochNo: epoch,
      items: items.filter((item) => item.epochNo === epoch),
    });
  return {
    epochs,
    firstEpoch: first,
    lastEpoch: last,
    nextCursor: last > 600 ? String(last - 1) : null,
    prevCursor: null,
    hasActivity: items.length > 0,
    matchingEventCount: items.length,
    chainEpoch: 609,
    ...extra,
  };
}
const chainPage = page(
  609,
  606,
  [entry('vote-a', 608, 30, 'chain'), entry('vote-b', 606, 10, 'chain')],
  {
    registrationEpoch: 600,
    recordStartEpoch: 600,
    updatedAt: at(609),
    figuresRevision: '7',
  },
);
const sitePage = page(
  609,
  606,
  [entry('note-1', 608, 40, '1694.io'), entry('note-2', 608, 5, '1694.io')],
  { registrationEpoch: null, recordStartEpoch: 602 },
);
const results = (
  chain: SourceResults['chain'],
  site: SourceResults['site'],
): SourceResults => ({ chain, site });

describe('mergeSourcePages', () => {
  test('places every source entry in its chronological epoch slot, whichever source answered first', () => {
    const merged = mergeSourcePages(
      results(
        { state: 'loaded', page: chainPage },
        { state: 'loaded', page: sitePage },
      ),
      'older',
    );
    expect(
      merged.epochs.find((e) => e.epochNo === 608)?.items.map((i) => i.id),
    ).toEqual(['note-1', 'vote-a', 'note-2']);
    expect(merged).toMatchObject({
      firstEpoch: 609,
      lastEpoch: 606,
      emptyEpochs: [609, 607],
      registrationEpoch: 600,
      recordStartEpoch: 600,
      hasActivity: true,
      matchingEventCount: 4,
      nextCursor: '605',
      updatedAt: at(609),
      figuresRevision: '7',
      pendingSources: [],
      failedSources: [],
      olderSources: ['chain', 'site'],
    });
  });

  test('a pending source is never an empty history: no empty epochs, unknown counts, no cursor yet', () => {
    const empty = page(609, 606, []);
    const merged = mergeSourcePages(
      results({ state: 'pending' }, { state: 'loaded', page: empty }),
      'older',
    );
    expect(merged).toMatchObject({
      epochs: [],
      emptyEpochs: [],
      hasActivity: undefined,
      matchingEventCount: undefined,
      nextCursor: null,
      pendingSources: ['chain'],
      registrationEpoch: null,
    });
  });

  test('a failed source keeps the other source, flags itself and is asked again with the next page', () => {
    const merged = mergeSourcePages(
      results({ state: 'failed' }, { state: 'loaded', page: sitePage }),
      'older',
    );
    expect(merged).toMatchObject({
      failedSources: ['chain'],
      hasActivity: true,
      emptyEpochs: [],
      recordStartEpoch: null,
      updatedAt: null,
      olderSources: ['chain', 'site'],
      nextCursor: '605',
    });
    expect(merged.epochs.map((e) => e.epochNo)).toEqual([608]);
  });

  test('deduplicates a stable identity returned twice, and stops when no source has more', () => {
    const last = page(601, 600, [entry('vote-c', 600, 1, 'chain')], {
      nextCursor: null,
    });
    const merged = mergeSourcePages(
      results(
        { state: 'loaded', page: last },
        { state: 'loaded', page: { ...last, nextCursor: null } },
      ),
      'older',
    );
    expect(merged.epochs.flatMap((e) => e.items.map((i) => i.id))).toEqual([
      'vote-c',
    ]);
    expect(merged.nextCursor).toBeNull();
    expect(
      mergeSourcePages(
        results({ state: 'done' }, { state: 'loaded', page: last }),
        'older',
      ).olderSources,
    ).toEqual([]);
  });

  test('newer pages run oldest first and stop at the chain epoch', () => {
    const newer = page(609, 607, [entry('n', 608, 0, 'chain')], {
      prevCursor: null,
    });
    const merged = mergeSourcePages(
      results(
        {
          state: 'loaded',
          page: { ...newer, firstEpoch: 607, lastEpoch: 609 },
        },
        { state: 'done' },
      ),
      'newer',
    );
    expect(merged.epochs.map((e) => e.epochNo)).toEqual([607, 608, 609]);
    expect(merged.prevCursor).toBeNull();
  });
});

describe('gap fill', () => {
  test('a source whose window ended short fills exactly to the other source in the load direction', () => {
    const shortChain = page(609, 607, [entry('v', 608, 0, 'chain')]);
    const longSite = page(609, 603, [entry('n', 603, 0, '1694.io')]);
    expect(gapToFill(shortChain, longSite, 'older')).toBe(603);
    expect(gapToFill(longSite, shortChain, 'older')).toBeNull();
    expect(
      gapToFill({ ...shortChain, nextCursor: null }, longSite, 'older'),
    ).toBeNull();
    const fill = page(606, 603, [entry('w', 604, 0, 'chain')], {
      nextCursor: '602',
    });
    const joined = joinSourcePages(shortChain, fill, 'older');
    expect(joined.epochs.map((e) => e.epochNo)).toEqual([
      609, 608, 607, 606, 605, 604, 603,
    ]);
    expect(joined).toMatchObject({
      firstEpoch: 609,
      lastEpoch: 603,
      nextCursor: '602',
    });
  });
  test('fills newer windows towards the tip', () => {
    const lag = {
      ...page(603, 601, []),
      firstEpoch: 601,
      lastEpoch: 603,
      prevCursor: '604',
    };
    const lead = { ...page(606, 601, []), firstEpoch: 601, lastEpoch: 606 };
    expect(gapToFill(lag, lead, 'newer')).toBe(606);
  });
});
