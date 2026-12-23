import type { Queue } from 'bullmq';
import { expect, it } from 'vitest';
import { QUEUE_LIST } from './queue-list';
import { QueueBoardAdapter } from './queue-board.adapter';

const adapter = (name: string) =>
  new QueueBoardAdapter({
    name,
    opts: {},
    metaValues: { version: 'bullmq' },
  } as unknown as Queue);

it('shows the plain name of every listed job, and an unlisted name as it is', () => {
  for (const { name, jobs } of QUEUE_LIST) {
    const board = adapter(name);
    for (const [stored, plain] of Object.entries(jobs))
      expect(board.format('name', { name: stored }, stored)).toBe(plain);
    expect(board.format('name', { name: 'new-job' }, 'new-job')).toBe(
      'new-job',
    );
  }
});

it('shows saved progress as counts, never the captured records', () => {
  const progress = adapter('budget-upstream-voters').format('progress', {
    revision: 'abc',
    startedAt: 1,
    listCache: { page: { voter: 'stake1private' } },
    selected: ['a', 'b'],
    captured: [{ voter: 'stake1private' }],
  });
  expect(progress).toEqual({ listCache: 1, selected: 2, captured: 1 });
});

it('keeps numeric progress', () => {
  expect(adapter('sitemap').format('progress', 40)).toBe(40);
});
