import { blake2bHex } from 'blakejs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { MetadataFetcher } from '../drep/metadata-fetcher';
import { recoverAnchor } from '../drep/gateway-drep-profile';
import { clearUnverifiedDrepNames } from '../drep/unverified-drep-name';
import {
  drepCredential,
  pinnedDirectoryGateway,
  type PinnedRowInput,
} from '../../test/helpers/pinned-directory';
import { DrepNameIndex } from './drep-name-index';

const id = (letter: string, form: 'key' | 'script' = 'key') =>
  drepCredential(letter.repeat(56), form);
const document = (givenName: string) =>
  Buffer.from(JSON.stringify({ body: { givenName, motivations: 'secret' } }));
const cid = (letter: string) => 'Qm' + letter.repeat(44);

const recovered = document('Blockjóck DRep');
const changed = document('Everstake DRep');
const rows: PinnedRowInput[] = [
  {
    drep_id: id('a'),
    amount: '10',
    metadata: {
      url: `ipfs://${cid('a')}`,
      hash: blake2bHex(recovered, undefined, 32),
      json_metadata: null,
      error: { code: 'HTTP_RESPONSE_ERROR' },
    },
  },
  {
    drep_id: id('b', 'script'),
    amount: '30',
    active: false,
    metadata: {
      url: 'https://b.example/drep.json',
      hash: '0'.repeat(64),
      json_metadata: null,
      error: { code: 'HASH_MISMATCH' },
    },
  },
  {
    drep_id: id('c'),
    amount: '20',
    metadata: {
      url: 'https://c.example/drep.json',
      hash: '1'.repeat(64),
      json_metadata: { body: { givenName: 'Named DRep' } },
    },
  },
  { drep_id: id('d'), amount: '5' },
];
const all = { type: 'drep', include_retired: 'false' } as const;

describe('DrepNameIndex', () => {
  let gateway: ReturnType<typeof pinnedDirectoryGateway>;
  let index: DrepNameIndex;
  const fetch = vi.fn<(url: string) => Promise<Buffer>>();

  afterEach(() => void vi.useRealTimers());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    clearUnverifiedDrepNames();
    gateway = pinnedDirectoryGateway(rows);
    fetch
      .mockReset()
      .mockImplementation((url) =>
        Promise.resolve(url.startsWith('ipfs:') ? recovered : changed),
      );
    index = new DrepNameIndex(
      gateway as unknown as BlockfrostService,
      { fetch } as unknown as MetadataFetcher,
    );
  });

  const ids = (q: string, filters: Parameters<DrepNameIndex['search']>[1]) =>
    index.search(q, filters).map((hit) => hit.id);

  it('has nothing to add before its first refresh', () => {
    expect(ids('drep', all)).toEqual([]);
  });

  it('finds recovered and unverified names, ignoring case and accents', async () => {
    await index.refresh();
    expect(ids(' BLOCKJOCK ', all)).toEqual([id('a')]);
    expect(ids('everst', all)).toEqual([id('b', 'script')]);
    expect(ids('secret', all)).toEqual([]);
    expect(ids('named', all)).toEqual([]);
  });

  it('applies filters and orders matches by the chosen sort', async () => {
    await index.refresh();
    const [a, b] = [id('a'), id('b', 'script')];
    expect(
      ids('drep', { ...all, sort: 'voting_power', order: 'desc' }),
    ).toEqual([b, a]);
    expect(ids('drep', { ...all, sort: 'name', order: 'asc' })).toEqual([a, b]);
    expect(ids('drep', { ...all, drep_status: 'active' })).toEqual([a]);
    expect(ids('drep', { ...all, credential: 'script' })).toEqual([b]);
  });

  it('keeps the last good index when a refresh fails', async () => {
    await index.refresh();
    gateway.readGatewayGovernance.mockRejectedValue(new Error('timeout'));
    await index.refresh();
    expect(ids('blockjock', all)).toEqual([id('a')]);
  });

  it('keeps a recovered name while its document cannot be read', async () => {
    await index.refresh();
    vi.setSystemTime(Date.now() + 15 * 60_000);
    fetch.mockRejectedValue(new Error('IPFS gateway down'));
    gateway.readGatewayGovernance.mockImplementation(
      pinnedDirectoryGateway([{ ...rows[0], active: false }])
        .readGatewayGovernance,
    );
    await index.refresh();
    expect(index.search('blockjock', all)).toMatchObject([
      { id: id('a'), status: 'inactive' },
    ]);
  });

  it('drops a name once the DRep registers another document', async () => {
    await index.refresh();
    fetch.mockRejectedValue(new Error('IPFS gateway down'));
    gateway.readGatewayGovernance.mockImplementation(
      pinnedDirectoryGateway([
        {
          ...rows[0],
          metadata: {
            url: `ipfs://${cid('b')}`,
            hash: '2'.repeat(64),
            json_metadata: null,
            error: { code: 'HTTP_RESPONSE_ERROR' },
          },
        },
      ]).readGatewayGovernance,
    );
    await index.refresh();
    expect(ids('blockjock', all)).toEqual([]);
  });

  it('leaves the documents cached for visitors alone', async () => {
    const fetcher = { fetch } as unknown as MetadataFetcher;
    const shared = new DrepNameIndex(
      gateway as unknown as BlockfrostService,
      fetcher,
    );
    const visited = { url: `ipfs://${cid('v')}`, hash: '3'.repeat(64) };
    await recoverAnchor(visited, fetcher);
    gateway.readGatewayGovernance.mockImplementation(
      pinnedDirectoryGateway(
        Array.from({ length: 70 }, (_, i) => ({
          drep_id: drepCredential(i.toString(16).padStart(56, '0')),
          amount: '1',
          metadata: {
            url: `ipfs://${cid('a')}`,
            hash: i.toString(16).padStart(64, '0'),
            json_metadata: null,
            error: { code: 'HTTP_RESPONSE_ERROR' },
          },
        })),
      ).readGatewayGovernance,
    );
    expect(await shared.refresh()).toBe(true);
    fetch.mockClear();
    await recoverAnchor(visited, fetcher);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('finds a retired DRep only when retired DReps are included', async () => {
    gateway.readGatewayGovernance.mockImplementation(
      pinnedDirectoryGateway([{ ...rows[0], retired: true }])
        .readGatewayGovernance,
    );
    await index.refresh();
    expect(ids('blockjock', all)).toEqual([]);
    expect(ids('blockjock', { ...all, include_retired: 'true' })).toEqual([
      id('a'),
    ]);
  });
});
