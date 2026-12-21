import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { NOTE_OG_THROTTLE_MS } from '../queue';
import type { DRepRecord } from './drep';
import {
  backendNoteReader,
  NOTE_OG,
  noteOg,
  noteType,
  renderNote,
  type NoteReader,
  type PublicNote,
} from './note';

const HASH = Array.from({ length: 28 }, (_, i) => i + 1);
const DREP = bech32.encode('drep', bech32.toWords(HASH), 200);
const TITLE = 'Why I am voting No on the 2027 developer ecosystem withdrawal';

/** The records behind the Penpot board "OG — Public note" (#790). */
const note = (overrides: Partial<PublicNote> = {}): PublicNote => ({
  id: 8,
  title: TITLE,
  visibility: 'everyone',
  createdAt: '2026-12-18T21:30:00.000Z',
  author: { voterId: DREP },
  ...overrides,
});
const author: DRepRecord = {
  retired: false,
  metadata: {
    json_metadata: {
      body: { givenName: { '@value': 'Ada Lovelace Governance Collective' } },
    },
  },
};

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};
const pngSize = (png: Buffer) => ({
  width: png.readUInt32BE(16),
  height: png.readUInt32BE(20),
});
const reader = (overrides: Partial<NoteReader> = {}): NoteReader => ({
  note: vi.fn(async () => note()),
  author: vi.fn(async () => author),
  listedIds: vi.fn(async () => []),
  ...overrides,
});
const runnerFor = (source: NoteReader, latest: string | null = null) => {
  const store = {
    latestHash: vi.fn<() => Promise<string | null>>(async () => latest),
    save: vi.fn(async () => undefined),
    remove: vi.fn(async () => true),
  };
  const runner = new OgRenderRunner(
    new OgTypeRegistry([noteType(source)]),
    store,
    { png: async () => Buffer.from('png') },
    { add: vi.fn(), getJob: vi.fn() } as never,
  );
  return { runner, store };
};

describe('Public note OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderNote(noteOg(note(), author));
    expect(texts(node)).toEqual([
      'Public note',
      'AL',
      'Note',
      TITLE,
      'Ada Lovelace Governance Collective · 18 Dec 2026',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('names the author by the short DRep ID when the gateway has no record', () => {
    expect(noteOg(note(), null)?.author).toBe(
      `${DREP.slice(0, 13)}…${DREP.slice(-5)}`,
    );
    expect(noteOg(note({ author: { voterId: null } }), null)?.author).toBe(
      'DRep',
    );
  });

  it('has no figure model for a note that is not public', () => {
    expect(noteOg(note({ visibility: 'delegators' }), author)).toBeNull();
    expect(noteOg(note({ visibility: 'myself' }), author)).toBeNull();
  });

  it('enqueues on change only: a minute throttle, no sweep, removal when gone', () => {
    const type = noteType(reader());
    expect(type.type).toBe(NOTE_OG);
    expect(type.cadence).toEqual({
      throttleMs: NOTE_OG_THROTTLE_MS,
      removeWhenMissing: true,
    });
  });

  it('hashes title, author and date: a new title gets a new hash', async () => {
    const first = await runnerFor(reader()).runner.render({
      type: NOTE_OG,
      id: '8',
      source: 'event',
    });
    const retitled = await runnerFor(
      reader({ note: async () => note({ title: 'A new title' }) }),
    ).runner.render({ type: NOTE_OG, id: '8', source: 'event' });
    expect(first).toMatchObject({ rendered: true });
    expect(retitled).toMatchObject({ rendered: true });
    expect((first as { hash: string }).hash).not.toBe(
      (retitled as { hash: string }).hash,
    );
    const { runner, store } = runnerFor(
      reader(),
      (first as { hash: string }).hash,
    );
    expect(
      await runner.render({ type: NOTE_OG, id: '8', source: 'event' }),
    ).toMatchObject({ skipped: 'unchanged' });
    expect(store.save).not.toHaveBeenCalled();
  });

  it('deletes the stored image when the note narrows, is deleted or is someone else’s id', async () => {
    for (const source of [
      reader({ note: async () => null }),
      reader({ note: async () => note({ visibility: 'delegators' }) }),
      reader({ note: async () => note({ id: 9 }) }),
    ]) {
      const { runner, store } = runnerFor(source, 'a'.repeat(32));
      expect(
        await runner.render({ type: NOTE_OG, id: '8', source: 'event' }),
      ).toEqual({ type: NOTE_OG, id: '8', skipped: 'missing', removed: true });
      expect(store.remove).toHaveBeenCalledWith(NOTE_OG, '8');
      expect(store.save).not.toHaveBeenCalled();
    }
  });

  it('keeps the stored image when the backend cannot be read', async () => {
    const { runner, store } = runnerFor(
      reader({
        note: async () => {
          throw new Error('GET /notes/8/single answered 503');
        },
      }),
      'a'.repeat(32),
    );
    await expect(
      runner.render({ type: NOTE_OG, id: '8', source: 'event' }),
    ).rejects.toThrow('503');
    expect(store.remove).not.toHaveBeenCalled();
  });

  it('refuses ids that are not note keys without reading', async () => {
    const source = reader();
    const type = noteType(source);
    for (const id of ['08', '0', 'abc', '99999999999'])
      expect(await type.load(id)).toBeNull();
    expect(source.note).not.toHaveBeenCalled();
  });
});

describe('backend note reader', () => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const backend = (response: Response) => {
    const fetcher = vi.fn(async () => response);
    return {
      fetcher,
      source: backendNoteReader(() => 'http://backend:3000/', fetcher),
    };
  };

  it('reads the note signed out from the single-note endpoint', async () => {
    const { fetcher, source } = backend(
      respond({ ...note(), content: 'Body', comments: [], reactions: [] }),
    );
    expect(await source.note('8')).toEqual(note());
    expect(fetcher).toHaveBeenCalledWith(
      'http://backend:3000/notes/8/single',
      expect.objectContaining({ redirect: 'error' }),
    );
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBeUndefined();
    expect(JSON.stringify(init.headers)).not.toMatch(/cookie|authorization/i);
  });

  it('treats 403, 404 and the delegator teaser as not public', async () => {
    expect(await backend(respond({}, 404)).source.note('8')).toBeNull();
    expect(await backend(respond({}, 403)).source.note('8')).toBeNull();
    expect(
      await backend(
        respond({ status: 'for_delegators', author: { drepId: 1 } }),
      ).source.note('8'),
    ).toBeNull();
  });

  it('throws on any other failure, so the job retries', async () => {
    await expect(backend(respond({}, 503)).source.note('8')).rejects.toThrow(
      '503',
    );
  });

  it('reads the author record from the voter endpoint', async () => {
    const { fetcher, source } = backend(respond(author));
    expect(await source.author(DREP)).toMatchObject({ retired: false });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend:3000/dreps/${DREP}/voter`,
      expect.anything(),
    );
  });

  it('lists the notes on the signed-out global list for the backfill', async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('page=1')
        ? respond({ notes: [{ id: 7 }, { id: 9 }], totalPages: 2 })
        : respond({ notes: [{ id: 7 }, { id: 12 }], totalPages: 2 }),
    );
    const source = backendNoteReader(() => 'http://backend:3000/', fetcher);
    await expect(noteType(source).backfillIds?.()).resolves.toEqual([
      '7',
      '9',
      '12',
    ]);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      'http://backend:3000/notes/all?page=1',
      'http://backend:3000/notes/all?page=2',
    ]);
  });
});
