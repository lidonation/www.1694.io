import { describe, expect, it, vi } from 'vitest';
import { ogContentHash, stableJson } from './og-hash';
import { OgRenderRunner } from './og-render';
import { OgRenderer, OG_HEIGHT, OG_WIDTH } from './og-renderer';
import { defineOgType, OgTypeRegistry } from './og-type';
import { scheduleOgSweeps } from './og-images.worker';
import { enqueueOgRender, ogRenderJobId, OG_RENDER_JOB } from './queue';

type Fixture = { title: string; yes: number; status: string };

const fixtureType = (
  over: Partial<Parameters<typeof defineOgType<Fixture>>[0]> = {},
) =>
  defineOgType<Fixture>({
    type: 'fixture',
    load: async (id) =>
      id === 'gone'
        ? null
        : { title: `Object ${id}`, yes: 61.5, status: 'open' },
    hashInput: (data) => data,
    cadence: {
      throttleMs: 30_000,
      sweep: { pattern: '*/10 * * * *', ids: async () => ['a', 'b'] },
      frozen: (data) => data.status === 'enacted',
    },
    render: (data) => ({
      type: 'div',
      props: {
        style: {
          width: OG_WIDTH,
          height: OG_HEIGHT,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 64,
          background: '#0b1020',
          color: '#f4f6fb',
          fontFamily: 'Source Sans 3',
        },
        children: [
          {
            type: 'div',
            props: { style: { fontSize: 32 }, children: '1694.io' },
          },
          {
            type: 'div',
            props: {
              style: { fontSize: 64, fontWeight: 700 },
              children: data.title,
            },
          },
          {
            type: 'div',
            props: { style: { fontSize: 40 }, children: `Yes ${data.yes}%` },
          },
        ],
      },
    }),
    ...over,
  });

const harness = (type = fixtureType(), latest: string | null = null) => {
  const saved: { hash: string; png: Buffer }[] = [];
  const store = {
    latestHash: vi.fn(async () => latest),
    save: vi.fn(async (_t: string, _i: string, hash: string, png: Buffer) => {
      saved.push({ hash, png });
    }),
  };
  const renderer = { png: vi.fn(async () => Buffer.from('png')) };
  const queue = { add: vi.fn(async () => undefined) };
  const runner = new OgRenderRunner(
    new OgTypeRegistry([type]),
    store,
    renderer,
    queue,
  );
  return { runner, store, renderer, queue, saved };
};

describe('OG content hash', () => {
  it('is the same for the same figures, whatever the key order', () => {
    expect(ogContentHash({ a: 1, b: [2, { c: 3 }] })).toBe(
      ogContentHash({ b: [2, { c: 3 }], a: 1 }),
    );
    expect(stableJson({ b: 1n, a: undefined })).toBe('{"b":"1"}');
    expect(ogContentHash({ a: 1 })).toMatch(/^[0-9a-f]{32}$/);
  });

  it('rejects non-plain objects that would all hash as {}', () => {
    expect(() => stableJson({ m: new Map([['a', 1]]) })).toThrow(TypeError);
    expect(() => stableJson(new Set([1]))).toThrow(TypeError);
    expect(stableJson(Object.create(null))).toBe('{}');
  });

  it('moves when the data, the type version or the template version changes', () => {
    const base = ogContentHash({ yes: 61 });
    expect(ogContentHash({ yes: 62 })).not.toBe(base);
    expect(ogContentHash({ yes: 61 }, 2)).not.toBe(base);
    expect(ogContentHash({ yes: 61 }, 1, 2)).not.toBe(base);
  });
});

describe('OG render runner', () => {
  it('renders, uploads and records a new object', async () => {
    const h = harness();
    const result = await h.runner.render({ type: 'fixture', id: 'x' });
    expect(result).toMatchObject({ rendered: true });
    expect(h.store.save).toHaveBeenCalledWith(
      'fixture',
      'x',
      expect.stringMatching(/^[0-9a-f]{32}$/),
      Buffer.from('png'),
      'en',
    );
  });

  it('skips the upload when the stored hash already matches', async () => {
    const first = harness();
    await first.runner.render({ type: 'fixture', id: 'x' });
    const again = harness(fixtureType(), first.saved[0].hash);
    expect(
      await again.runner.render({ type: 'fixture', id: 'x' }),
    ).toMatchObject({ skipped: 'unchanged' });
    expect(again.renderer.png).not.toHaveBeenCalled();
    expect(again.store.save).not.toHaveBeenCalled();
  });

  it('re-renders after a type version bump', async () => {
    const first = harness();
    await first.runner.render({ type: 'fixture', id: 'x' });
    const bumped = harness(fixtureType({ version: 2 }), first.saved[0].hash);
    expect(
      await bumped.runner.render({ type: 'fixture', id: 'x' }),
    ).toMatchObject({ rendered: true });
    expect(bumped.saved[0].hash).not.toBe(first.saved[0].hash);
  });

  it('leaves unknown types and missing objects alone', async () => {
    const h = harness();
    expect(await h.runner.render({ type: 'nope', id: 'x' })).toMatchObject({
      skipped: 'unknown-type',
    });
    expect(
      await h.runner.render({ type: 'fixture', id: 'gone' }),
    ).toMatchObject({ skipped: 'missing' });
    expect(h.store.save).not.toHaveBeenCalled();
  });

  it('sweeps skip frozen objects that already have an image; change events do not', async () => {
    const enacted = fixtureType({
      load: async () => ({ title: 't', yes: 70, status: 'enacted' }),
    });
    const h = harness(enacted, 'a'.repeat(32));
    expect(
      await h.runner.render({ type: 'fixture', id: 'x', source: 'sweep' }),
    ).toMatchObject({ skipped: 'frozen' });
    expect(
      await h.runner.render({ type: 'fixture', id: 'x', source: 'backfill' }),
    ).toMatchObject({ skipped: 'frozen' });
    expect(
      await h.runner.render({ type: 'fixture', id: 'x', source: 'event' }),
    ).toMatchObject({ rendered: true });
  });

  it('a sweep queues each id with the per-object dedupe key and type throttle', async () => {
    const h = harness();
    expect(await h.runner.sweep({ type: 'fixture' })).toEqual({
      type: 'fixture',
      queued: 2,
    });
    expect(h.queue.add).toHaveBeenCalledWith(
      OG_RENDER_JOB,
      { type: 'fixture', id: 'a', source: 'sweep' },
      expect.objectContaining({
        delay: 30_000,
        deduplication: { id: 'og-sweep:fixture:a', keepLastIfActive: true },
      }),
    );
  });

  it('sweeps once per epoch across pods and restarts, and again when a sweep failed', async () => {
    let epoch = 611;
    let swept: number | null = null;
    const epochs = {
      sweptEpoch: async () => swept,
      saveSweptEpoch: async (_: string, value: number) => {
        swept = value;
      },
    };
    const type = fixtureType({
      // Without a list, the sweep covers every object with a stored image.
      cadence: { sweep: { pattern: '20 * * * *', epoch: async () => epoch } },
    });
    const pod = () => {
      const h = harness(type);
      const ids = vi.fn(async () => ['a', 'b']);
      const runner = new OgRenderRunner(
        new OgTypeRegistry([type]),
        { ...h.store, ids },
        h.renderer,
        h.queue,
        [],
        epochs,
      );
      return { ...h, ids, sweep: () => runner.sweep({ type: 'fixture' }) };
    };
    const broken = pod();
    broken.queue.add
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('queue down'));
    await expect(broken.sweep()).rejects.toThrow('queue down');
    await expect(pod().sweep()).resolves.toMatchObject({ queued: 2 });
    const idle = pod();
    await expect(idle.sweep()).resolves.toEqual({ type: 'fixture', queued: 0 });
    expect(idle.ids).not.toHaveBeenCalled();
    epoch = 612;
    await expect(pod().sweep()).resolves.toMatchObject({ queued: 2 });
  });

  it('says a sweep was skipped when its type no longer has one', async () => {
    const h = harness();
    expect(await h.runner.sweep({ type: 'retired' })).toEqual({
      type: 'retired',
      queued: 0,
      skipped: 'no-sweep',
    });
    expect(h.queue.add).not.toHaveBeenCalled();
  });

  it('keeps sweep and change-event dedupe keys apart', () => {
    expect(ogRenderJobId('fixture', 'a', 'sweep')).not.toBe(
      ogRenderJobId('fixture', 'a'),
    );
  });
});

describe('OG queue helpers', () => {
  it('keys every enqueue for one object the same way', async () => {
    const queue = { add: vi.fn(async () => undefined) };
    await enqueueOgRender(queue, 'governance-action', 'abc#0');
    expect(ogRenderJobId('governance-action', 'abc#0')).toBe(
      'og:governance-action:abc#0',
    );
    expect(queue.add).toHaveBeenCalledWith(
      OG_RENDER_JOB,
      { type: 'governance-action', id: 'abc#0', source: 'event' },
      expect.objectContaining({
        delay: 60_000,
        deduplication: {
          id: 'og:governance-action:abc#0',
          keepLastIfActive: true,
        },
      }),
    );
  });

  it('schedules one recurring sweep per type with a cadence', async () => {
    const queue = { upsertJobScheduler: vi.fn(async () => undefined) };
    const noSweep = fixtureType({ type: 'static-page', cadence: {} });
    expect(
      await scheduleOgSweeps(queue as never, [fixtureType(), noSweep]),
    ).toEqual(['fixture']);
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'og-sweep-fixture',
      { pattern: '*/10 * * * *' },
      expect.objectContaining({ name: 'og-sweep', data: { type: 'fixture' } }),
    );
  });

  it('rejects duplicate type registrations', () => {
    expect(() => new OgTypeRegistry([fixtureType(), fixtureType()])).toThrow(
      /twice/,
    );
  });
});

describe('OG renderer', () => {
  it('renders a fixture to a 1200x630 PNG under 1s and 300 KB', async () => {
    const renderer = new OgRenderer();
    const type = fixtureType();
    const data = await type.load('fixture');
    await renderer.png(type.render(data)); // warm fonts and wasm
    const started = performance.now();
    const png = await renderer.png(type.render(data));
    const elapsed = performance.now() - started;
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(png.length).toBeLessThan(300 * 1024);
    expect(elapsed).toBeLessThan(1000);
  });
});
