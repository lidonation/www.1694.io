import { blake2bHex } from 'blakejs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { MetadataFetcher } from '../drep/metadata-fetcher';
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

  beforeEach(() => {
    clearUnverifiedDrepNames();
    gateway = pinnedDirectoryGateway(rows);
    const fetch = vi.fn((url: string) =>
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
