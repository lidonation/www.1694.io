import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderRunner } from '../og-render';
import { OgRenderer } from '../og-renderer';
import { OgTypeRegistry } from '../og-type';
import { GOVERNANCE_ACTION_OG_THROTTLE_MS } from '../queue';
import {
  backendActionReader,
  GOVERNANCE_ACTION_OG,
  governanceActionOg,
  governanceActionType,
  renderGovernanceAction,
  type GovernanceActionReader,
  type GovernanceActionSource,
} from './governance-action';

const ID = 'gov_action1fixture';
const LONG_TITLE =
  'Amend the Cardano Constitution to clarify treasury withdrawal limits, net change limits, ' +
  'the role of the Constitutional Committee in budget review, and guardrails for every future amendment';

/** The record behind the Penpot board "OG — Governance action" (#790). */
const record = (
  overrides: Partial<GovernanceActionSource> = {},
): GovernanceActionSource => ({
  id: ID,
  title: 'Withdraw ₳ 12,500,000 for the 2027 Cardano developer ecosystem',
  type: 'treasury-withdrawal',
  status: 'voting',
  expirationEpoch: 612,
  anchor: { state: 'match' },
  lifecycle: { ratification: null, enactment: null, expiry: null, drop: null },
  votes: {
    votingBodies: ['drep', 'committee'],
    tallies: [
      {
        body: 'drep',
        yesPercentage: 62.4,
        threshold: 67,
        membersSeated: null,
        seatedYes: null,
      },
      {
        body: 'committee',
        yesPercentage: 71.43,
        threshold: 66.67,
        membersSeated: 7,
        seatedYes: 5,
      },
    ],
  },
  ...overrides,
});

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
  source: GovernanceActionSource | null,
  live: string[] = [ID],
): GovernanceActionReader => ({
  record: vi.fn(async () => source),
  liveIds: vi.fn(async () => live),
  allIds: vi.fn(async () => live),
});

describe('governance action OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderGovernanceAction(governanceActionOg(record()));
    expect(texts(node)).toEqual([
      'Governance action',
      'Voting open',
      'Withdraw ₳ 12,500,000 for the 2027 Cardano developer ecosystem',
      'Treasury withdrawal · expires epoch 612',
      'DReps',
      '62.4% Yes',
      '· needs 67%',
      'SPOs',
      'Does not vote',
      'Constitutional Committee',
      '5 of 7 Yes',
      '· needs 66.67%',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('cuts a long title like the long-title board and still renders', async () => {
    const node = renderGovernanceAction(
      governanceActionOg(
        record({ title: LONG_TITLE, type: 'new-constitution' }),
      ),
    );
    const [, , headline, kicker] = texts(node);
    expect(headline.endsWith('…')).toBe(true);
    expect(headline.length).toBeLessThanOrEqual(140);
    expect(kicker).toBe('New constitution · expires epoch 612');
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('marks a body passing only against the exact ledger threshold', () => {
    const bars = governanceActionOg(
      record({
        votes: {
          votingBodies: ['drep', 'spo', 'committee'],
          tallies: [
            { body: 'drep', yesPercentage: 70, threshold: 67 },
            // Fallback threshold is display only: never passing.
            {
              body: 'spo',
              yesPercentage: 90,
              threshold: null,
              fallbackThreshold: 51,
            },
            { body: 'committee', yesPercentage: 50, threshold: 66.67 },
          ],
        },
      }),
    ).bars;
    expect(bars.map((bar) => [bar.body, bar.passing, bar.threshold])).toEqual([
      ['drep', true, 67],
      ['spo', false, 51],
      ['committee', false, 66.67],
    ]);
  });

  it('labels terminal states with the epoch the status took effect', () => {
    const cases = [
      [
        'ratified',
        { ratification: { epoch: 600 } },
        'Ratified',
        'ratified epoch 600',
      ],
      [
        'enacted',
        { enactment: { epoch: 601 } },
        'Enacted',
        'enacted epoch 601',
      ],
      ['expired', { expiry: { epoch: 613 } }, 'Expired', 'expired epoch 613'],
      ['dropped', { drop: { epoch: 605 } }, 'Dropped', 'dropped epoch 605'],
    ] as const;
    for (const [status, lifecycle, chip, epoch] of cases) {
      const node = renderGovernanceAction(
        governanceActionOg(
          record({
            status,
            lifecycle: {
              ratification: null,
              enactment: null,
              expiry: null,
              drop: null,
              ...lifecycle,
            },
          }),
        ),
      );
      expect(texts(node)).toContain(chip);
      expect(texts(node)).toContain(`Treasury withdrawal · ${epoch}`);
    }
  });

  it('hides an unreachable anchor title, as the page does', () => {
    const data = governanceActionOg(
      record({ anchor: { state: 'unreachable' } }),
    );
    expect(data.title).toBeNull();
    expect(texts(renderGovernanceAction(data))[2]).toBe('Governance action');
  });

  it('hashes only what the image prints: a figure change moves it, sub-display noise does not', () => {
    const definition = governanceActionType(reader(record()));
    const hash = (source: GovernanceActionSource) =>
      ogContentHash(definition.hashInput(governanceActionOg(source)));
    const base = hash(record());
    const noisy = record();
    noisy.votes.tallies[0].yesPercentage = 62.4001;
    expect(hash(noisy)).toBe(base);
    const moved = record();
    moved.votes.tallies[0].yesPercentage = 63.1;
    expect(hash(moved)).not.toBe(base);
    expect(hash(record({ status: 'ratified' }))).not.toBe(base);
  });

  it('throttles to 15 minutes, sweeps live actions hourly and freezes terminal ones', async () => {
    const source = reader(record(), ['a', 'b']);
    const definition = governanceActionType(source);
    expect(definition.type).toBe(GOVERNANCE_ACTION_OG);
    expect(definition.cadence.throttleMs).toBe(
      GOVERNANCE_ACTION_OG_THROTTLE_MS,
    );
    expect(GOVERNANCE_ACTION_OG_THROTTLE_MS).toBe(15 * 60_000);
    expect(definition.cadence.sweep?.pattern).toBe('0 * * * *');
    await expect(definition.cadence.sweep?.ids()).resolves.toEqual(['a', 'b']);
    for (const status of ['voting', 'ratified'] as const)
      expect(
        definition.cadence.frozen?.(governanceActionOg(record({ status }))),
      ).toBe(false);
    for (const status of ['enacted', 'expired', 'dropped'] as const)
      expect(
        definition.cadence.frozen?.(governanceActionOg(record({ status }))),
      ).toBe(true);
  });

  it('renders a terminal action once on its status change, then the sweep leaves it', async () => {
    const saved: string[] = [];
    let latest: string | null = null;
    const store = {
      latestHash: vi.fn(async () => latest),
      save: vi.fn(async (_t: string, _i: string, hash: string) => {
        saved.push(hash);
        latest = hash;
      }),
    };
    const png = { png: vi.fn(async () => Buffer.from('png')) };
    const queue = { add: vi.fn() };
    let current = record();
    const runner = new OgRenderRunner(
      new OgTypeRegistry([
        governanceActionType({
          record: async () => current,
          liveIds: async () => [ID],
          allIds: async () => [ID],
        }),
      ]),
      store,
      png,
      queue,
    );
    const job = (source: 'event' | 'sweep') => ({
      type: GOVERNANCE_ACTION_OG,
      id: ID,
      source,
    });
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    current = record({
      status: 'expired',
      lifecycle: {
        ratification: null,
        enactment: null,
        expiry: { epoch: 613 },
        drop: null,
      },
    });
    expect(await runner.render(job('event'))).toMatchObject({ rendered: true });
    expect(saved).toHaveLength(2);
    // A later figure correction on a frozen action is not picked up by sweeps.
    current.votes.tallies[0].yesPercentage = 10;
    expect(await runner.render(job('sweep'))).toMatchObject({
      skipped: 'frozen',
    });
    expect(saved).toHaveLength(2);
  });

  it('skips an action the API does not have', async () => {
    const definition = governanceActionType(reader(null));
    await expect(definition.load(ID)).resolves.toBeNull();
  });

  it('keeps the last image while the tally is unavailable instead of drawing every body as not voting', async () => {
    const down = record();
    down.votes = { tallyState: 'unavailable', votingBodies: [], tallies: [] };
    await expect(
      governanceActionType(reader(down)).load(ID),
    ).resolves.toBeNull();
    const up = record();
    up.votes.tallyState = 'open';
    await expect(
      governanceActionType(reader(up)).load(ID),
    ).resolves.toMatchObject({ status: 'voting' });
  });
});

describe('backend action reader', () => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it('reads the public record and refuses another spelling of the id', async () => {
    const fetcher = vi.fn(async () => respond(record()));
    const read = backendActionReader(() => 'http://backend/', fetcher);
    await expect(read.record(ID)).resolves.toMatchObject({ id: ID });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend/governance-actions/${ID}`,
      expect.objectContaining({ redirect: 'error' }),
    );
    await expect(read.record('abc#0')).resolves.toBeNull();
  });

  it('answers null on 404 and throws on other failures so the job retries', async () => {
    const missing = backendActionReader(
      () => 'http://backend',
      async () => respond({}, 404),
    );
    await expect(missing.record(ID)).resolves.toBeNull();
    const down = backendActionReader(
      () => 'http://backend',
      async () => respond({}, 503),
    );
    await expect(down.record(ID)).rejects.toThrow(/503/);
    const unset = backendActionReader(() => undefined);
    await expect(unset.record(ID)).rejects.toThrow(/OG_SOURCE_API_URL/);
  });

  it('pages through voting, pending and ratified actions for the sweep', async () => {
    const pages: Record<string, unknown> = {
      'voting&pageSize=100&page=1': {
        data: [{ id: 'a' }, { id: 'b' }],
        totalPages: 2,
      },
      'voting&pageSize=100&page=2': { data: [{ id: 'c' }], totalPages: 2 },
      'pending&pageSize=100&page=1': {
        data: [{ id: 'b' }, { id: 'd' }],
        totalPages: 1,
      },
      // Ratified is not final: enactment still changes the image.
      'ratified&pageSize=100&page=1': { data: [{ id: 'e' }], totalPages: 1 },
    };
    const fetcher = vi.fn(async (url: string) =>
      respond(pages[url.split('status=')[1]]),
    );
    const read = backendActionReader(() => 'http://backend', fetcher);
    await expect(read.liveIds()).resolves.toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('pages through actions of every status for the backfill', async () => {
    const pages: Record<string, unknown> = {
      '/governance-actions?pageSize=100&page=1': {
        data: [{ id: 'a' }, { id: 'b' }],
        totalPages: 2,
      },
      '/governance-actions?pageSize=100&page=2': {
        data: [{ id: 'c' }],
        totalPages: 2,
      },
    };
    const fetcher = vi.fn(async (url: string) =>
      respond(pages[url.replace('http://backend', '')]),
    );
    const read = backendActionReader(() => 'http://backend', fetcher);
    await expect(read.allIds()).resolves.toEqual(['a', 'b', 'c']);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(governanceActionType(read).backfillIds?.()).resolves.toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
