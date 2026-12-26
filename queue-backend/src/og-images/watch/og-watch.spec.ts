import { describe, expect, it, vi } from 'vitest';
import type { OgWatchState } from '../og-watch.state';
import type { OgObservation, OgWatch } from './og-watch';
import { watchHarness } from './og-watch.fixture';
import { ogWatchJob, OgWatchWorker } from './og-watch.worker';
import schedules from '../../scheduler/recurring-jobs.json';

function source(initial: Record<string, string>) {
  const world = {
    prints: initial,
    extra: {} as Record<string, Partial<OgObservation>>,
    unread: new Map<string, string>(),
  };
  /** A queue pod: it holds nothing but what it reads. */
  const pod = (): OgWatch => ({
    type: 'survey',
    throttleMs: 1000,
    observe: vi.fn(async () => ({
      current: new Map(
        Object.entries(world.prints).map(([id, print]) => [
          id,
          { print, ...world.extra[id] },
        ]),
      ),
      unread: world.unread,
    })),
  });
  return { world, pod };
}

describe('share image watch run', () => {
  it('records the first view, then queues each change once across pods', async () => {
    const h = watchHarness();
    const { world, pod } = source({ a: '1', b: '1' });
    const [first, second] = [pod(), pod()];
    expect(await h.run(first)).toMatchObject({ changed: 0, queued: 0 });
    world.prints = { a: '2', b: '1', c: '1' };
    expect(await h.run(second)).toEqual({
      type: 'survey',
      watched: 3,
      changed: 2,
      queued: 2,
    });
    expect(await h.run(first)).toMatchObject({ changed: 0, queued: 0 });
    expect(h.taken()).toEqual(['survey/a', 'survey/c']);
  });

  it('after a restart redraws only what changed while the pods were down', async () => {
    const h = watchHarness();
    const { world, pod } = source({ a: '1', b: '1' });
    await h.run(pod());
    world.prints = { a: '1', b: '2' };
    await h.run(pod());
    expect(h.taken()).toEqual(['survey/b']);
  });

  it('treats the first object after an empty view as a change', async () => {
    const h = watchHarness();
    const { world, pod } = source({});
    await h.run(pod());
    world.prints = { a: '1' };
    await h.run(pod());
    expect(h.taken()).toEqual(['survey/a']);
  });

  it.each(['source', 'queue', 'related'] as const)(
    'fails when the %s fails, and the next run finds the same changes',
    async (part) => {
      const h = watchHarness();
      const { world, pod } = source({ a: '1' });
      await h.run(pod());
      world.prints = { a: '2' };
      const broken = pod();
      if (part === 'source')
        broken.observe = async () => {
          throw new Error('gateway down');
        };
      if (part === 'queue') h.failures.queue = true;
      if (part === 'related')
        world.extra.a = {
          related: async () => {
            throw new Error('database down');
          },
        };
      await expect(h.run(broken)).rejects.toThrow(/down/);
      h.taken();
      h.failures.queue = false;
      world.extra = {};
      await h.run(pod());
      expect(h.taken()).toEqual(['survey/a']);
    },
  );

  it('queues what it could read, then fails for the records it could not', async () => {
    const h = watchHarness();
    const { world, pod } = source({ a: '1', b: '1' });
    await h.run(pod());
    world.prints = { a: '2' };
    world.unread = new Map([['b', 'answered 500']]);
    await expect(h.run(pod())).rejects.toThrow(
      /^1 survey records .* b \(answered 500\)$/,
    );
    expect(h.taken()).toEqual(['survey/a']);
    world.prints = { a: '2', b: '2' };
    world.unread = new Map();
    await h.run(pod());
    expect(h.taken()).toEqual(['survey/b']);
  });

  it('reports a final change once and then forgets the object', async () => {
    const h = watchHarness();
    const { world, pod } = source({ a: '1', b: '1' });
    await h.run(pod());
    world.prints = { a: 'done', b: '1' };
    world.extra.a = { final: true };
    await h.run(pod());
    expect(h.taken()).toEqual(['survey/a']);
    expect([...h.saved.get('survey').keys()]).toEqual(['b']);
  });
});

describe('share image watch worker', () => {
  it('fails a job it does not know', async () => {
    const worker = new OgWatchWorker([], {} as never, {} as OgWatchState);
    await expect(
      worker.process({ name: 'og-watch-note' } as never),
    ).rejects.toThrow('Unknown share image watcher: og-watch-note');
  });

  it('is scheduled at the pace each watcher had in the backend', () => {
    const minutes = (type: string) =>
      schedules.find(({ name }) => name === ogWatchJob(type))?.pattern;
    expect(minutes('governance-action')).toBe('*/5 * * * *');
    expect(minutes('survey')).toBe('2-59/5 * * * *');
    expect(minutes('drep')).toBe('4,19,34,49 * * * *');
    expect(minutes('funded-entity')).toBe('8,23,38,53 * * * *');
  });
});
