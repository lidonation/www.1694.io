import { bech32 } from 'bech32';
import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { MAX_PHOTO_BYTES, MAX_PHOTO_SIDE } from '../inline-image';
import { ogContentHash } from '../og-hash';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { DREP_OG_THROTTLE_MS } from '../queue';
import {
  backendDRepReader,
  canonicalDRepId,
  DREP_OG,
  drepOg,
  drepType,
  epochSweep,
  renderDRep,
  type DRepFigures,
  type DRepParticipation,
  type DRepReader,
  type DRepRecord,
} from './drep';

const HASH = Array.from({ length: 28 }, (_, i) => i + 1);
const ID = bech32.encode('drep', bech32.toWords(HASH), 200);
/** The same credential in CIP-129 spelling. */
const CIP129 = bech32.encode('drep', bech32.toWords([0x22, ...HASH]), 200);
const LONG_NAME =
  'The Extraordinarily Long-Named Decentralised Governance Collective for Open Treasury Oversight, ' +
  'Public Accountability, Constitutional Review and Community Education across Every Region';
/** 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PHOTO = `data:image/png;base64,${PNG.toString('base64')}`;

/** The records behind the Penpot board "OG — DRep profile" (#790). */
const record = (overrides: Partial<DRepRecord> = {}): DRepRecord => ({
  view: ID,
  type: 'drep',
  active: true,
  retired: false,
  voting_power: '48200000.000000',
  image_url: null,
  metadata: {
    json_metadata: {
      body: { givenName: { '@value': 'Ada Lovelace Governance Collective' } },
    },
  },
  ...overrides,
});
const figures = (overrides: Partial<DRepFigures> = {}): DRepFigures => ({
  epoch: 611,
  summary: { epochChanges: { epoch: 611, joined: 38, left: 12 } },
  ...overrides,
});
const participation = { rate: 94.1234 };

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
const model = (
  r: Partial<DRepRecord> = {},
  f: Partial<DRepFigures> = {},
  photo: string | null = null,
) => drepOg(ID, record(r), figures(f), participation, photo);

const reader = (overrides: Partial<DRepReader> = {}): DRepReader => ({
  record: vi.fn(async () => record()),
  figures: vi.fn(async () => figures()),
  participation: vi.fn(async () => participation),
  photo: vi.fn(async () => PHOTO),
  epoch: vi.fn(async () => 611),
  activeIds: vi.fn(async () => [ID]),
  allIds: vi.fn(async () => [ID]),
  ...overrides,
});

describe('DRep OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderDRep(model());
    expect(texts(node)).toEqual([
      'DRep profile',
      'AL',
      'Active',
      'Ada Lovelace Governance Collective',
      `${ID.slice(0, 13)}…${ID.slice(-5)}`,
      'Voting power',
      '₳\u00a048.2M',
      'epoch 611',
      'Delegators this epoch',
      '+38 / −12',
      'joined / left',
      'Participation',
      '94.12%',
      'since registration',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('cuts a long name like the long-name board, draws the photo, and still renders', async () => {
    const node = renderDRep(
      model(
        { metadata: { json_metadata: { body: { givenName: LONG_NAME } } } },
        {},
        PHOTO,
      ),
    );
    // A photo replaces the initials, so the name follows the status chip.
    const [, chip, name] = texts(node);
    expect(chip).toBe('Active');
    expect(name.endsWith('…')).toBe(true);
    expect(LONG_NAME.startsWith(name.slice(0, -1))).toBe(true);
    expect(JSON.stringify(node)).toContain(PHOTO);
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('names a DRep the way the page does and labels its status', () => {
    expect(model({ metadata: null, drep_name: 'Claimed name' }).name).toBe(
      'Claimed name',
    );
    expect(model({ metadata: null }).name).toBe('No name provided');
    expect(model({ active: false }).status).toBe('inactive');
    expect(
      texts(renderDRep(model({ retired: true, active: false }))),
    ).toContain('Retired');
    expect(
      drepOg(ID, record({ type: 'voting_option' }), figures(), null, null),
    ).toBeNull();
  });

  it('never shows zero for delegator movements it cannot prove', () => {
    for (const summary of [
      { epochChanges: null },
      { epochChanges: { epoch: 610, joined: 3, left: 0 } },
    ]) {
      const data = model({}, { summary });
      expect(data.changes).toBeNull();
      expect(texts(renderDRep(data))).toContain('—');
    }
  });

  it('says why there is no participation rate instead of a bare dash', async () => {
    const drawn = (value: DRepParticipation | null) => {
      const node = renderDRep(drepOg(ID, record(), figures(), value, null));
      const all = texts(node);
      expect(all).not.toContain('—');
      return { node, tile: all.slice(all.indexOf('Participation') + 1, -1) };
    };
    const unverified = drawn({ rate: null, reason: 'history_unverified' });
    expect(unverified.tile).toEqual(['Checking history', 'no rate yet']);
    expect(unverified.node).toMatchSnapshot();
    const png = await new OgRenderer().png(unverified.node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    expect(drawn({ rate: null, reason: 'no_closed_actions' }).tile).toEqual([
      'None yet',
      'no closed actions',
    ]);
    for (const other of [
      null,
      { rate: null },
      { rate: null, reason: 'registration_unavailable' },
      { rate: null, reason: 'constructor' },
    ])
      expect(drawn(other).tile).toEqual([
        'Not available',
        'since registration',
      ]);
    // A reason means the totals are not a rate, as on the profile page.
    expect(drawn({ rate: 98.2, reason: 'history_unverified' }).tile).toEqual([
      'Checking history',
      'no rate yet',
    ]);
    expect(drawn({ rate: 0, reason: null }).tile).toEqual([
      '0.00%',
      'since registration',
    ]);
  });

  it('hashes only what the image prints: a figure or photo change moves it, stake noise does not', () => {
    const { hashInput } = drepType(reader());
    const hash = (data: ReturnType<typeof model>) =>
      ogContentHash(hashInput(data));
    const base = hash(model());
    expect(hash(model({ voting_power: '48200001.000000' }))).toBe(base);
    expect(hash(model({ voting_power: '51000000.000000' }))).not.toBe(base);
    expect(
      hash(
        model(
          {},
          { summary: { epochChanges: { epoch: 611, joined: 39, left: 12 } } },
        ),
      ),
    ).not.toBe(base);
    // A rate that starts flowing re-renders the card on the next sweep.
    expect(
      hash(
        drepOg(
          ID,
          record(),
          figures(),
          { rate: null, reason: 'history_unverified' },
          null,
        ),
      ),
    ).not.toBe(base);
    expect(hash(model({}, {}, PHOTO))).not.toBe(base);
    expect(JSON.stringify(hashInput(model({}, {}, PHOTO)))).not.toContain(
      'base64',
    );
  });

  it('collapses change bursts into a minute, sweeps active DReps once per epoch', async () => {
    const type = drepType(reader());
    expect(type.type).toBe(DREP_OG);
    expect(type.cadence.throttleMs).toBe(DREP_OG_THROTTLE_MS);
    expect(type.cadence.sweep?.pattern).toBe('20 * * * *');

    let epoch = 611;
    const source = {
      epoch: vi.fn(async () => epoch),
      activeIds: vi.fn(async () => [ID]),
    };
    const sweep = epochSweep(source);
    expect(await sweep()).toEqual([ID]);
    expect(await sweep()).toEqual([]);
    epoch = 612;
    expect(await sweep()).toEqual([ID]);
    expect(source.activeIds).toHaveBeenCalledTimes(2);
  });

  it('retries the epoch sweep on the next check when listing fails', async () => {
    const activeIds = vi
      .fn<() => Promise<string[]>>()
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValue([ID]);
    const sweep = epochSweep({ epoch: async () => 611, activeIds });
    await expect(sweep()).rejects.toThrow('503');
    expect(await sweep()).toEqual([ID]);
  });

  it('redraws a retired DRep whose rate arrived after its card was drawn', async () => {
    const store = {
      latestHash: vi.fn<() => Promise<string | null>>(async () => null),
      save: vi.fn(async () => undefined),
    };
    let rate: DRepParticipation = { rate: null, reason: 'history_unverified' };
    const runner = new OgRenderRunner(
      new OgTypeRegistry([
        drepType(
          reader({
            record: async () => record({ retired: true }),
            participation: async () => rate,
          }),
        ),
      ]),
      store,
      { png: async () => Buffer.from('png') },
      { add: vi.fn(), getJob: vi.fn() } as never,
    );
    const first = await runner.render({
      type: DREP_OG,
      id: ID,
      source: 'event',
    });
    expect(first).toMatchObject({ rendered: true });
    store.latestHash.mockResolvedValue((first as { hash: string }).hash);
    const backfill = () =>
      runner.render({ type: DREP_OG, id: ID, source: 'backfill' });
    expect(await backfill()).toMatchObject({ skipped: 'unchanged' });
    rate = participation;
    expect(await backfill()).toMatchObject({ rendered: true });
  });

  it('refuses another spelling of the id and DReps the API does not have', async () => {
    const source = reader();
    const type = drepType(source);
    expect(await type.load(CIP129)).toBeNull();
    expect(source.record).not.toHaveBeenCalled();
    expect(
      await drepType(reader({ record: async () => null })).load(ID),
    ).toBeNull();
    expect(await type.load(ID)).toMatchObject({
      name: 'Ada Lovelace Governance Collective',
    });
  });

  it('spells every DRep credential as CIP-105', () => {
    expect(canonicalDRepId(CIP129)).toBe(ID);
    expect(canonicalDRepId(ID)).toBe(ID);
    expect(canonicalDRepId('drep_always_abstain')).toBeNull();
    expect(canonicalDRepId('pool1notadrep')).toBeNull();
  });
});

describe('backend DRep reader', () => {
  const respond = (body: unknown, status = 200, headers: HeadersInit = {}) =>
    new Response(
      // A Buffer is a valid fetch body; the DOM typings only miss its generic.
      body instanceof Uint8Array
        ? (body as unknown as BodyInit)
        : JSON.stringify(body),
      { status, headers },
    );

  it('reads the public records from OG_SOURCE_API_URL and answers null on 404', async () => {
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('/voter') ? respond(record()) : respond({}, 404),
    );
    const source = backendDRepReader(() => 'http://backend:8000/', fetcher);
    expect(await source.record(ID)).toMatchObject({ active: true });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend:8000/dreps/${ID}/voter`,
      expect.objectContaining({ redirect: 'error' }),
    );
    expect(await source.figures(ID)).toBeNull();
  });

  it('throws on other failures so the job retries and the last image stays', async () => {
    const source = backendDRepReader(
      () => 'http://backend:8000',
      async () => respond({ participation: null }, 503),
    );
    await expect(source.participation(ID)).rejects.toThrow('503');
    await expect(backendDRepReader(() => undefined).record(ID)).rejects.toThrow(
      'OG_SOURCE_API_URL',
    );
  });

  it('inlines a PNG or JPEG photo through the media proxy and refuses anything else', async () => {
    const photoFrom = (
      body: Uint8Array,
      headers: HeadersInit = {},
      status = 200,
    ) =>
      backendDRepReader(
        () => 'http://backend:8000',
        async () => respond(body, status, headers),
      ).photo('ipfs://photo');
    expect(await photoFrom(PNG)).toBe(PHOTO);
    // SOI, a 16-byte APP0, then a baseline frame of 64×48.
    const jpeg = (width: number, height: number) =>
      Buffer.from([
        0xff,
        0xd8,
        0xff,
        0xe0,
        0,
        16,
        ...Array(14).fill(0),
        0xff,
        0xc0,
        0,
        17,
        8,
        height >> 8,
        height & 255,
        width >> 8,
        width & 255,
        3,
        ...Array(9).fill(0),
      ]);
    expect(await photoFrom(jpeg(64, 48))).toMatch(/^data:image\/jpeg;base64,/);
    expect(await photoFrom(jpeg(MAX_PHOTO_SIDE + 1, 48))).toBeNull();
    const wide = Buffer.from(PNG);
    wide.writeUInt32BE(MAX_PHOTO_SIDE + 1, 16);
    expect(await photoFrom(wide)).toBeNull();
    expect(await photoFrom(Buffer.from('<svg/>'))).toBeNull();
    expect(await photoFrom(PNG, {}, 500)).toBeNull();
    expect(
      await photoFrom(PNG, { 'content-length': String(MAX_PHOTO_BYTES + 1) }),
    ).toBeNull();
    expect(
      await photoFrom(Buffer.concat([PNG, Buffer.alloc(MAX_PHOTO_BYTES)])),
    ).toBeNull();
    const fetcher = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect(
      await backendDRepReader(() => 'http://b', fetcher as never).photo(
        'https://x/y.png?a=1',
      ),
    ).toBeNull();
    expect(fetcher).toHaveBeenCalledWith(
      `http://b/dreps/media?assetUrl=${encodeURIComponent('https://x/y.png?a=1')}`,
      expect.anything(),
    );
  });

  it('draws a WebP photo as a PNG and refuses one it cannot decode', async () => {
    const photoFrom = (body: Uint8Array) =>
      backendDRepReader(
        () => 'http://backend:8000',
        async () => respond(body),
      ).photo('ipfs://photo');
    const webp = (width: number, height: number) =>
      sharp({
        create: { width, height, channels: 4, background: '#3366ccff' },
      })
        .webp({ lossless: true })
        .toBuffer();
    const drawn = await photoFrom(await webp(1600, 900));
    expect(drawn).toMatch(/^data:image\/png;base64,/);
    const png = await sharp(
      Buffer.from(drawn.split(',')[1], 'base64'),
    ).metadata();
    expect([png.format, png.width, png.height]).toEqual(['png', 512, 288]);
    expect(await photoFrom(await webp(MAX_PHOTO_SIDE + 1, 48))).toBeNull();
    expect(await photoFrom((await webp(64, 48)).subarray(0, 24))).toBeNull();
  });

  it('pages through active DReps in CIP-105 spelling for the sweep, and reads the epoch', async () => {
    const other = bech32.encode(
      'drep',
      bech32.toWords(HASH.map((b) => b + 1)),
      200,
    );
    const pages: Record<string, unknown> = {
      '1': {
        data: [{ drepId: CIP129 }, { view: 'drep_always_abstain' }],
        totalPages: 2,
      },
      '2': { data: [{ drepId: other }], totalPages: 2 },
    };
    const fetcher = vi.fn(async (url: string) =>
      url.includes('/parameters')
        ? respond({ epoch: 612, min_fee_a: 44 })
        : respond(pages[url.split('page=')[1]]),
    );
    const source = backendDRepReader(() => 'http://b', fetcher);
    expect(await source.activeIds()).toEqual([ID, other]);
    expect(fetcher.mock.calls[0][0]).toBe(
      'http://b/dreps?onChainStatus=active&perPage=100&page=1',
    );
    expect(await source.epoch()).toBe(612);
  });

  it('lists every DRep, retired ones included, for the backfill', async () => {
    const fetcher = vi.fn(async (_url: string) =>
      respond({ data: [{ drepId: ID }], totalPages: 1 }),
    );
    const source = backendDRepReader(() => 'http://b', fetcher);
    await expect(drepType(source).backfillIds?.()).resolves.toEqual([ID]);
    expect(fetcher.mock.calls[0][0]).toBe(
      'http://b/dreps?includeRetired=true&perPage=100&page=1',
    );
  });
});
