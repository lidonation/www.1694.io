import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderer } from '../og-renderer';
import {
  backendFundedActionReader,
  governanceActionWorkOg,
  governanceActionWorkType,
  renderGovernanceActionWork,
  type ActionWorkSource,
  type FundedActionSource,
} from './governance-action-work';

const ID = 'gov_action1fixture';
const PROJECT = { instanceId: 'contract', projectId: 'CTW-26-0003' };
const states = [
  'paid',
  'paid',
  'paid',
  'paused',
  'scheduled',
  'scheduled',
  'scheduled',
  'scheduled',
  'scheduled',
  'replaced',
];

const record = (
  over: Partial<FundedActionSource> = {},
): FundedActionSource => ({
  id: ID,
  title: 'IO: Consensus Initiative',
  type: 'treasury-withdrawal',
  status: 'enacted',
  anchor: { state: 'match' },
  lifecycle: {
    ratification: { epoch: 633 },
    enactment: { epoch: 634 },
    expiry: null,
    drop: null,
  },
  treasury: {
    distribution: {
      contracts: [
        {
          id: PROJECT.projectId,
          instance: PROJECT.instanceId,
          // Each milestone pays in two assets, so it is listed twice.
          milestones: states.flatMap((state, index) => [
            { position: index + 1, state },
            { position: index + 1, state },
          ]),
        },
        {
          id: PROJECT.projectId,
          instance: 'another contract',
          milestones: [{ position: 1, state: 'paid' }],
        },
      ],
    },
    tracking: { matches: [PROJECT] },
  },
  ...over,
});
const work = (commits = 968): ActionWorkSource => ({
  work: { totals: { commits, pullRequestsMerged: 412, issuesClosed: 1297 } },
});

const texts = (node: OgNode): string[] => {
  if (node === null || node === undefined || node === false) return [];
  if (typeof node === 'string' || typeof node === 'number')
    return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  return texts(node.props.children);
};
const reader = (source: FundedActionSource | null, read = work()) => ({
  record: vi.fn(async () => source),
  work: vi.fn(async () => read),
  ids: vi.fn(async () => [ID]),
});

describe('work done OG image', () => {
  it('draws the milestones paid and the work in the code as a 1200×630 PNG', async () => {
    const node = renderGovernanceActionWork(
      governanceActionWorkOg(record(), work()),
    );
    expect(texts(node)).toEqual([
      'Work done',
      'Enacted',
      'IO: Consensus Initiative',
      'Treasury withdrawal · enacted epoch 634',
      'Milestones paid',
      '3 of 9',
      '1 paused',
      'Commits',
      '968',
      'Pull requests merged',
      '412',
      'Issues closed',
      '1,297',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  it('leaves out what is not known instead of drawing a zero', async () => {
    const bare = governanceActionWorkOg(record({ treasury: null }), {
      work: null,
    });
    expect(bare).toMatchObject({ milestones: null, code: null });
    const node = renderGovernanceActionWork(bare);
    expect(texts(node)).not.toContain('0');
    expect(texts(node)).not.toContain('Commits');
    await expect(new OgRenderer().png(node)).resolves.toBeInstanceOf(Buffer);
  });

  it('moves its hash with the work, and with nothing it does not print', () => {
    const definition = governanceActionWorkType(reader(record()));
    const hash = (source: FundedActionSource, read: ActionWorkSource) =>
      ogContentHash(definition.hashInput(governanceActionWorkOg(source, read)));
    const base = hash(record(), work());
    expect(hash(record({ expirationEpoch: 1 } as never), work())).toBe(base);
    expect(hash(record(), work(969))).not.toBe(base);
  });

  it('draws only an enacted treasury withdrawal', async () => {
    for (const over of [{ status: 'ratified' as const }, { type: 'info' }]) {
      const source = reader(record(over));
      await expect(
        governanceActionWorkType(source).load(ID),
      ).resolves.toBeNull();
      expect(source.work).not.toHaveBeenCalled();
    }
    await expect(
      governanceActionWorkType(reader(null)).load(ID),
    ).resolves.toBeNull();
  });

  it('is swept daily after GitHub was read, and never frozen', async () => {
    const { cadence, backfillIds } = governanceActionWorkType(reader(record()));
    expect(cadence.sweep?.pattern).toBe('40 5 * * *');
    await expect(cadence.sweep?.ids()).resolves.toEqual([ID]);
    await expect(backfillIds()).resolves.toEqual([ID]);
    expect(cadence.frozen).toBeUndefined();
  });

  it('reads the record, its work and the list of enacted withdrawals', async () => {
    const answers: Record<string, unknown> = {
      [`/governance-actions/${ID}`]: record(),
      [`/governance-actions/${ID}/work`]: work(),
      '/governance-actions?status=enacted&type=treasury-withdrawal&pageSize=100&page=1':
        { data: [{ id: ID }], totalPages: 1 },
    };
    const api = backendFundedActionReader(
      () => 'http://backend',
      async (input) => {
        const body = answers[String(input).replace('http://backend', '')];
        return new Response(JSON.stringify(body ?? {}), {
          status: body ? 200 : 503,
        });
      },
    );
    await expect(api.record(ID)).resolves.toMatchObject({ id: ID });
    await expect(api.work(ID)).resolves.toEqual(work());
    await expect(api.ids()).resolves.toEqual([ID]);
    // A failed read is tried again; it never draws an image without the work.
    await expect(api.work('other')).rejects.toThrow(/503/);
  });
});
