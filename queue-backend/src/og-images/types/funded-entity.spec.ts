import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { FUNDED_ENTITY_OG_THROTTLE_MS } from '../queue';
import {
  backendFundedEntityReader,
  FUNDED_ENTITY_OG,
  fundedEntityOg,
  fundedEntityType,
  MAX_PAYOUT_ACTIONS,
  payoutOf,
  renderFundedEntity,
  type EntityActionTie,
  type FundedEntityReader,
  type FundedEntitySource,
  type PayoutActionSource,
} from './funded-entity';

const SLUG = 'cardano-builders-guild-nairobi';
/** Figures keep the formatter's non-breaking space, in the model and drawn. */
const NB = '\u00a0';
const ADA = BigInt(1_000_000);
/** 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const LOGO = `data:image/png;base64,${PNG.toString('base64')}`;
const LOGO_PATH = '/images/funding-groups/input-output-0.png';
const withLogo = () =>
  entity({
    identity: { ...entity().identity, logo: { value: { dark: LOGO_PATH } } },
  });

/** The entity behind the Penpot board "OG — Funded entity" (#790). */
const entity = (
  overrides: Partial<FundedEntitySource> = {},
): FundedEntitySource => ({
  slug: SLUG,
  identity: {
    name: { value: 'Cardano Builders Guild Nairobi' },
    kind: { value: 'member_based_organisation' },
  },
  alsoOn1694: { groups: [{ slug: 'builders-guild' }] },
  ...overrides,
});
const tie = (
  id: string,
  overrides: Partial<EntityActionTie> = {},
): EntityActionTie => ({
  id,
  type: 'treasury-withdrawal',
  status: 'enacted',
  role: 'recipient',
  shared: false,
  ...overrides,
});
const action = (
  epoch: number | null,
  ...amounts: bigint[]
): PayoutActionSource => ({
  lifecycle: { enactment: epoch === null ? null : { epoch } },
  treasury: {
    withdrawals: amounts.map((amount) => ({
      amountLovelace: String(amount),
    })),
  },
});
/** ₳ 2.31M received since epoch 540; the latest ₳ 180,000 in epoch 609. */
const board = {
  a540: action(540, BigInt(1_330_000) * ADA),
  a580: action(580, BigInt(500_000) * ADA, BigInt(300_000) * ADA),
  a609: action(609, BigInt(180_000) * ADA + BigInt(999_999)),
};
const ties = [tie('a540'), tie('a580'), tie('a609')];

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
const reader = (
  record: FundedEntitySource | null = entity(),
  rows: EntityActionTie[] = ties,
  actions: Record<string, PayoutActionSource | null> = board,
  slugs: string[] = [SLUG],
): FundedEntityReader => ({
  entity: vi.fn(async () => record),
  ties: vi.fn(async () => rows),
  action: vi.fn(async (id: string) => actions[id] ?? null),
  slugs: vi.fn(async () => slugs),
  logo: vi.fn(async () => LOGO),
});

describe('funded entity OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const data = await fundedEntityType(reader()).load(SLUG);
    expect(data).not.toBeNull();
    const node = renderFundedEntity(data);
    expect(texts(node)).toEqual([
      'Funded entity',
      'CB',
      'MBO group',
      'Cardano Builders Guild Nairobi',
      'Member-based organisation',
      'Total received',
      `₳${NB}2.31M`,
      'since epoch 540',
      'Latest payout',
      `₳${NB}180,000`,
      'epoch 609',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('names an entity with no funding group treasury-funded, and its kind', () => {
    const data = fundedEntityOg(
      entity({
        identity: {
          name: { value: ' Open Source Office ' },
          kind: { value: 'open_source_project' },
        },
        alsoOn1694: { groups: [] },
      }),
      [],
    );
    expect(data).toMatchObject({
      name: 'Open Source Office',
      chip: 'Treasury-funded',
      kind: 'Open-source project',
    });
    const unknown = fundedEntityOg(
      entity({
        identity: { name: { value: 'Guild' }, kind: { value: 'cooperative' } },
      }),
      [],
    );
    expect(unknown.kind).toBeNull();
    expect(texts(renderFundedEntity(unknown)).slice(2, 4)).toEqual([
      'MBO group',
      'Guild',
    ]);
  });

  it('counts only enacted withdrawals the entity receives, never administers', async () => {
    const read = reader(entity(), [
      tie('a540'),
      tie('a580', { role: 'administrator' }),
      tie('a609', { status: 'ratified' }),
      tie('info', { type: 'info' }),
      tie('a540'),
    ]);
    const data = await fundedEntityType(read).load(SLUG);
    expect(data).toMatchObject({
      totalReceived: `₳${NB}1.33M`,
      firstEpoch: 540,
      latestPayout: `₳${NB}1,330,000`,
      latestEpoch: 540,
    });
    // The repeated tie is read once; the others are never read.
    expect(read.action).toHaveBeenCalledTimes(1);
  });

  it('leaves a payout shared with another entity out of both figures and counts it (#499)', async () => {
    const read = reader(entity(), [
      tie('a540'),
      tie('a580', { shared: true }),
      tie('a609', { shared: true }),
      tie('a609', { shared: true }),
      tie('a580', { shared: true, role: 'administrator' }),
    ]);
    const data = await fundedEntityType(read).load(SLUG);
    expect(data).toMatchObject({
      totalReceived: `₳${NB}1.33M`,
      latestPayout: `₳${NB}1,330,000`,
      latestEpoch: 540,
      sharedPayouts: 2,
    });
    // A shared action is never read: its amount is not this entity's alone.
    expect(read.action).toHaveBeenCalledTimes(1);
    expect(texts(renderFundedEntity(data))).toContain(
      'since epoch 540 · +2 shared',
    );
  });

  it('draws dashes and names the sharing when every payout is shared', () => {
    const drawn = texts(renderFundedEntity(fundedEntityOg(entity(), [], 1)));
    expect(drawn.slice(5, 8)).toEqual([
      'Total received',
      '—',
      '1 shared payout, not split',
    ]);
  });

  it('adds withdrawals enacted in the same epoch into one latest payout', () => {
    const data = fundedEntityOg(entity(), [
      { epoch: 600, lovelace: BigInt(10) * ADA },
      { epoch: 609, lovelace: BigInt(150_000) * ADA },
      { epoch: 609, lovelace: BigInt(30_000) * ADA },
    ]);
    expect(data.latestPayout).toBe(`₳${NB}180,000`);
    expect(data.latestEpoch).toBe(609);
  });

  it('draws dashes and no epochs before any payout', () => {
    const drawn = texts(renderFundedEntity(fundedEntityOg(entity(), [])));
    expect(drawn.slice(5)).toEqual([
      'Total received',
      '—',
      'no treasury payout yet',
      'Latest payout',
      '—',
      '1694.io · by 2 Lovelaces',
    ]);
  });

  it('takes no payout from an action not yet enacted or with no withdrawals', () => {
    expect(payoutOf(action(null, ADA))).toBeNull();
    expect(payoutOf(action(600))).toBeNull();
    expect(
      payoutOf({ lifecycle: { enactment: { epoch: 600 } }, treasury: null }),
    ).toBeNull();
    expect(payoutOf(action(600, ADA, BigInt(2) * ADA))).toEqual({
      epoch: 600,
      lovelace: BigInt(3) * ADA,
    });
  });

  it('hashes only what the image prints: a new payout or a rename moves it, sub-ADA noise does not', () => {
    const definition = fundedEntityType(reader());
    const hash = (record: FundedEntitySource, payouts: PayoutActionSource[]) =>
      ogContentHash(
        definition.hashInput(
          fundedEntityOg(
            record,
            payouts.map((p) => payoutOf(p)),
          ),
        ),
      );
    const base = hash(entity(), Object.values(board));
    expect(
      hash(entity(), [
        board.a540,
        board.a580,
        action(609, BigInt(180_000) * ADA + BigInt(1)),
      ]),
    ).toBe(base);
    expect(
      hash(entity(), [...Object.values(board), action(612, BigInt(5) * ADA)]),
    ).not.toBe(base);
    expect(
      hash(
        entity({
          identity: { ...entity().identity, name: { value: 'Renamed Guild' } },
        }),
        Object.values(board),
      ),
    ).not.toBe(base);
  });

  it('holds a render five minutes, sweeps every entity daily and freezes none', async () => {
    const definition = fundedEntityType(
      reader(entity(), ties, board, ['a', 'b']),
    );
    expect(definition.type).toBe(FUNDED_ENTITY_OG);
    expect(definition.cadence.throttleMs).toBe(FUNDED_ENTITY_OG_THROTTLE_MS);
    expect(FUNDED_ENTITY_OG_THROTTLE_MS).toBe(5 * 60_000);
    expect(definition.cadence.sweep?.pattern).toBe('40 3 * * *');
    await expect(definition.cadence.sweep?.ids()).resolves.toEqual(['a', 'b']);
    expect(definition.cadence.frozen).toBeUndefined();
  });

  it('re-renders on a new payout after the throttle, and skips an unchanged sweep', async () => {
    const saved: string[] = [];
    let latest: string | null = null;
    const store = {
      latestHash: vi.fn(async () => latest),
      save: vi.fn(async (_t: string, _i: string, hash: string) => {
        saved.push(hash);
        latest = hash;
      }),
    };
    const rows = [tie('a540')];
    const runner = new OgRenderRunner(
      new OgTypeRegistry([fundedEntityType(reader(entity(), rows))]),
      store,
      { png: vi.fn(async () => Buffer.from('png')) },
      { add: vi.fn() },
    );
    const job = (source: 'event' | 'sweep') => ({
      type: FUNDED_ENTITY_OG,
      id: SLUG,
      source,
    });
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    expect(await runner.render(job('sweep'))).toMatchObject({
      skipped: 'unchanged',
    });
    rows.push(tie('a609'));
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    expect(saved).toHaveLength(2);
    expect(saved[0]).not.toBe(saved[1]);
  });

  it('keeps the last image for a missing entity or one with too many payouts to read', async () => {
    await expect(fundedEntityType(reader(null)).load(SLUG)).resolves.toBeNull();
    const many = Array.from({ length: MAX_PAYOUT_ACTIONS + 1 }, (_, i) =>
      tie(`a${i}`),
    );
    const read = reader(entity(), many);
    await expect(fundedEntityType(read).load(SLUG)).resolves.toBeNull();
    expect(read.action).not.toHaveBeenCalled();
  });

  it('draws the logo in place of the initials, and hashes it by content', async () => {
    const read = reader(withLogo());
    const definition = fundedEntityType(read);
    const data = await definition.load(SLUG);
    expect(read.logo).toHaveBeenCalledWith(LOGO_PATH);
    expect(texts(renderFundedEntity(data))).not.toContain('CN');
    expect(JSON.stringify(renderFundedEntity(data))).toContain(LOGO);
    const hash = (logo: string | null) =>
      ogContentHash(definition.hashInput({ ...data, logo }));
    expect(hash(LOGO)).not.toBe(hash(null));
    expect(hash(LOGO)).not.toBe(hash(`${LOGO}AAAA`));
    const png = await new OgRenderer().png(renderFundedEntity(data));
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('prefers the square icon over the wide logo', async () => {
    const read = reader(
      entity({
        identity: {
          ...entity().identity,
          logo: { value: { dark: '/wide.svg', icon: '/icon.svg' } },
        },
      }),
    );
    await fundedEntityType(read).load(SLUG);
    expect(read.logo).toHaveBeenCalledWith('/icon.svg');
  });

  it('falls back to the wide logo when the icon cannot be drawn', async () => {
    const read = reader(
      entity({
        identity: {
          ...entity().identity,
          logo: { value: { dark: '/wide.png', icon: '/icon.webp' } },
        },
      }),
    );
    vi.mocked(read.logo).mockImplementation(async (path) =>
      path === '/wide.png' ? LOGO : null,
    );
    const data = await fundedEntityType(read).load(SLUG);
    expect(read.logo).toHaveBeenNthCalledWith(1, '/icon.webp');
    expect(read.logo).toHaveBeenNthCalledWith(2, '/wide.png');
    expect(data?.logo).toBe(LOGO);
  });

  it('draws initials for an entity with no logo, without looking one up', async () => {
    const read = reader();
    const data = await fundedEntityType(read).load(SLUG);
    expect(data?.logo).toBeNull();
    expect(read.logo).not.toHaveBeenCalled();
  });
});

describe('backend funded entity reader', () => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it('reads the profile, refusing a retired alias or another spelling of the slug', async () => {
    const fetcher = vi.fn(async () => respond(entity()));
    const read = backendFundedEntityReader(() => 'http://backend/', fetcher);
    await expect(read.entity(SLUG)).resolves.toMatchObject({ slug: SLUG });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend/entities/${SLUG}`,
      expect.objectContaining({ redirect: 'error' }),
    );
    await expect(read.entity('other')).resolves.toBeNull();
    const moved = backendFundedEntityReader(
      () => 'http://backend',
      async () => respond({ slug: 'new-slug', redirected: true }),
    );
    await expect(moved.entity(SLUG)).resolves.toBeNull();
  });

  it('pages every tie, defaulting a missing role to recipient', async () => {
    const pages: Record<string, unknown> = {
      [`/entities/${SLUG}/governance-actions?page=1&pageSize=100`]: {
        data: [{ id: 'a', type: 'treasury-withdrawal', status: 'enacted' }],
        totalPages: 2,
      },
      [`/entities/${SLUG}/governance-actions?page=2&pageSize=100`]: {
        data: [
          {
            id: 'b',
            type: 'treasury-withdrawal',
            status: 'enacted',
            role: 'administrator',
          },
        ],
        totalPages: 2,
      },
    };
    const read = backendFundedEntityReader(
      () => 'http://backend',
      async (url) =>
        respond(pages[String(url).replace('http://backend', '')] ?? {}, 200),
    );
    await expect(read.ties(SLUG)).resolves.toMatchObject([
      { id: 'a', role: 'recipient' },
      { id: 'b', role: 'administrator' },
    ]);
  });

  it('sweeps every directory page and answers null for a missing action', async () => {
    const read = backendFundedEntityReader(
      () => 'http://backend',
      async (url) => {
        const path = String(url).replace('http://backend', '');
        if (path === '/entities?page=1')
          return respond({
            data: [{ slug: 'a' }, { slug: 'b' }],
            totalPages: 2,
          });
        if (path === '/entities?page=2')
          return respond({ data: [{ slug: 'c' }], totalPages: 2 });
        return respond({}, 404);
      },
    );
    await expect(read.slugs()).resolves.toEqual(['a', 'b', 'c']);
    await expect(read.action('gov_action1x')).resolves.toBeNull();
  });

  it('throws on other failures so the job retries', async () => {
    const down = backendFundedEntityReader(
      () => 'http://backend',
      async () => respond({}, 503),
    );
    await expect(down.entity(SLUG)).rejects.toThrow(/503/);
  });

  it('reads catalogue logos from the site and uploads from the API, and nothing else', async () => {
    const upload = '/entity-logos/0b0f1c1e-1111-4222-8333-444455556666';
    const logo = (
      path: string,
      body: Uint8Array | string = PNG,
      status = 200,
    ) => {
      const fetcher = vi.fn(
        async () => new Response(body as BodyInit, { status }),
      );
      const read = backendFundedEntityReader(
        () => 'http://backend/',
        fetcher,
        () => 'http://site/',
      );
      return { fetcher, result: read.logo(path) };
    };
    const catalogue = logo(LOGO_PATH);
    await expect(catalogue.result).resolves.toBe(LOGO);
    expect(catalogue.fetcher).toHaveBeenCalledWith(
      `http://site${LOGO_PATH}`,
      expect.objectContaining({ redirect: 'error' }),
    );
    const uploaded = logo(upload);
    await expect(uploaded.result).resolves.toBe(LOGO);
    expect(uploaded.fetcher).toHaveBeenCalledWith(
      `http://backend${upload}`,
      expect.anything(),
    );
    for (const path of [
      'https://evil.test/a.png',
      '//evil.test/a.png',
      '/images/../x.png',
    ]) {
      const refused = logo(path);
      await expect(refused.result).resolves.toBeNull();
      expect(refused.fetcher).not.toHaveBeenCalled();
    }
    // A real export: XML declaration, DOCTYPE, then the drawing.
    const exported =
      '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg viewBox="0 0 1 1"/>';
    await expect(
      logo('/images/funding-groups/amaru-2.svg', exported).result,
    ).resolves.toMatch(/^data:image\/svg\+xml;base64,/);
    // SVG carries markup: drawn from the site's own files, never from uploads.
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';
    await expect(
      logo('/images/funding-groups/amaru-0.svg', svg).result,
    ).resolves.toMatch(/^data:image\/svg\+xml;base64,/);
    await expect(logo(upload, svg).result).resolves.toBeNull();
    // satori cannot size this one: initials, not a failed render.
    await expect(
      logo('/images/funding-groups/amaru-0.svg', '<svg fill="none"/>').result,
    ).resolves.toBeNull();
    await expect(logo(LOGO_PATH, 'gone', 404).result).resolves.toBeNull();
    const offline = backendFundedEntityReader(
      () => 'http://backend',
      fetch,
      () => undefined,
    );
    await expect(offline.logo(LOGO_PATH)).resolves.toBeNull();
  });
});
