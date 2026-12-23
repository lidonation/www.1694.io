import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import type { OgNode } from '../kit';
import { ogContentHash } from '../og-hash';
import { OgRenderer } from '../og-renderer';
import { VOTER_OG_THROTTLE_MS } from '../queue';
import {
  backendVoterReader,
  canonicalStakeAddress,
  renderVoter,
  VOTER_OG,
  voterOg,
  voterType,
  type VoterRecord,
} from './voter';

const KEY = Array.from({ length: 28 }, (_, i) => i + 7);
const ID = bech32.encode('stake', bech32.toWords([0xe1, ...KEY]), 200);
const TEST_ID = bech32.encode(
  'stake_test',
  bech32.toWords([0xe0, ...KEY]),
  200,
);
const DREP = bech32.encode('drep', bech32.toWords(KEY), 200);
const OTHER_DREP = bech32.encode(
  'drep',
  bech32.toWords([...KEY].reverse()),
  200,
);
const SHORT = `${ID.slice(0, 10)}…${ID.slice(-5)}`;

/** The record behind the Penpot board "OG — Voter" (#790). */
const record = (overrides: Partial<VoterRecord> = {}): VoterRecord => ({
  stake_address: ID,
  total_stake: 84210.5,
  current_delegation: { kind: 'drep', drep_id: DREP, source: 'blockfrost' },
  delegationHistory: [
    { drep_id: OTHER_DREP, drep_name: 'Earlier DRep', is_current: false },
    {
      drep_id: DREP,
      drep_name: 'Ada Lovelace Governance Collective',
      is_current: true,
    },
  ],
  ...overrides,
});
const model = (overrides: Partial<VoterRecord> = {}) =>
  voterOg(ID, record(overrides));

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

describe('voter OG image', () => {
  it('draws the Penpot board text, in order, and renders a 1200×630 PNG', async () => {
    const node = renderVoter(model());
    expect(texts(node)).toEqual([
      'Voter',
      '₳',
      'Delegated',
      SHORT,
      'Delegated to Ada Lovelace Governance Collective',
      'Delegation target',
      'Ada Lovelace Governance…',
      'Stake',
      '₳\u00a084.21K',
      '1694.io · by 2 Lovelaces',
    ]);
    expect(node).toMatchSnapshot();
    const png = await new OgRenderer().png(node);
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('labels every delegation the way the page does', () => {
    const abstain = model({
      current_delegation: {
        kind: 'always_abstain',
        drep_id: null,
        source: 'blockfrost',
      },
    });
    expect(abstain.target).toBe('Always Abstain');
    expect(texts(renderVoter(abstain))).toEqual(
      expect.arrayContaining(['Always abstain', 'Delegated to Always Abstain']),
    );
    const noConfidence = model({
      current_delegation: {
        kind: 'always_no_confidence',
        drep_id: null,
        source: 'local_snapshot',
      },
    });
    expect(texts(renderVoter(noConfidence))).toContain('No confidence');
    const none = model({
      current_delegation: { kind: 'none', drep_id: null, source: 'blockfrost' },
      delegationHistory: [],
    });
    expect(texts(renderVoter(none))).toEqual(
      expect.arrayContaining(['Not delegated', 'Not delegated to a DRep', '—']),
    );
    // A DRep with no published name shows its short ID, as the page does.
    const unnamed = model({ delegationHistory: [] });
    expect(unnamed.target).toBe(`${DREP.slice(0, 10)}…${DREP.slice(-6)}`);
    // Stake the API could not read prints a dash, never zero.
    expect(model({ total_stake: null }).stake).toBe('—');
  });

  it('refuses a record for another address and never guesses an unread delegation', () => {
    expect(voterOg(ID, record({ stake_address: TEST_ID }))).toBeNull();
    expect(() =>
      voterOg(
        ID,
        record({
          current_delegation: {
            kind: 'none',
            drep_id: null,
            source: 'unavailable',
          },
        }),
      ),
    ).toThrow(/unavailable/);
  });

  it('hashes only what the image prints: a delegation change moves it, stake noise does not', () => {
    const { hashInput } = voterType({ record: vi.fn(), epoch: vi.fn() });
    const hash = (data: ReturnType<typeof model>) =>
      ogContentHash(hashInput(data));
    const base = hash(model());
    expect(hash(model({ total_stake: 84210.51 }))).toBe(base);
    expect(hash(model({ total_stake: 91000 }))).not.toBe(base);
    expect(
      hash(
        model({
          current_delegation: {
            kind: 'drep',
            drep_id: OTHER_DREP,
            source: 'blockfrost',
          },
        }),
      ),
    ).not.toBe(base);
  });

  it('collapses bursts into a minute and sweeps stored voters once per epoch', async () => {
    const type = voterType({ record: vi.fn(), epoch: async () => 611 });
    expect(type.type).toBe(VOTER_OG);
    expect(type.cadence.throttleMs).toBe(VOTER_OG_THROTTLE_MS);
    expect(type.cadence.sweep?.pattern).toBe('35 * * * *');
    // No list of its own: the runner takes every voter with a stored image.
    expect(type.cadence.sweep?.ids).toBeUndefined();
    await expect(type.cadence.sweep?.epoch()).resolves.toBe(611);
    expect(type.cadence.frozen).toBeUndefined();
  });

  it('loads only the canonical stake address, and nothing the API does not have', async () => {
    const reader = {
      record: vi.fn(async (id: string) => record({ stake_address: id })),
      epoch: async () => 611,
    };
    const type = voterType(reader);
    expect(await type.load(ID)).toMatchObject({ shortAddress: SHORT });
    expect(await type.load(ID.toUpperCase())).toBeNull();
    expect(await type.load(DREP)).toBeNull();
    expect(reader.record).toHaveBeenCalledTimes(1);
    reader.record.mockResolvedValueOnce(null);
    expect(await type.load(ID)).toBeNull();
  });

  it('spells reward addresses only', () => {
    expect(canonicalStakeAddress(ID)).toBe(ID);
    expect(canonicalStakeAddress(TEST_ID)).toBe(TEST_ID);
    expect(canonicalStakeAddress(DREP)).toBeNull();
    // A testnet header under the mainnet prefix is another spelling.
    expect(
      canonicalStakeAddress(
        bech32.encode('stake', bech32.toWords([0xe0, ...KEY]), 200),
      ),
    ).toBeNull();
    expect(canonicalStakeAddress('stake1nope')).toBeNull();
  });
});

describe('backend voter reader', () => {
  const respond = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status });

  it('reads GET /voters/:id from OG_SOURCE_API_URL and answers null on 404', async () => {
    const fetcher = vi.fn(async () => respond(200, record()));
    const reader = backendVoterReader(() => 'http://backend:3000/', fetcher);
    expect(await reader.record(ID)).toMatchObject({ stake_address: ID });
    expect(fetcher).toHaveBeenCalledWith(
      `http://backend:3000/voters/${ID}`,
      expect.objectContaining({
        redirect: 'error',
        headers: expect.objectContaining({ 'x-og-render': '1' }),
      }),
    );
    fetcher.mockResolvedValueOnce(respond(404));
    expect(await reader.record(ID)).toBeNull();
  });

  it('throws on other failures so the job retries and the last image stays', async () => {
    const reader = backendVoterReader(
      () => 'http://backend:3000',
      vi.fn(async () => respond(502)),
    );
    await expect(reader.record(ID)).rejects.toThrow(/502/);
    await expect(
      backendVoterReader(() => undefined, vi.fn()).record(ID),
    ).rejects.toThrow(/OG_SOURCE_API_URL/);
  });
});
