import { ConfigService } from '@nestjs/config';
import { blake2bHex } from 'blakejs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  drepCredential,
  pinnedDirectoryGateway,
  type PinnedRowInput,
} from '../../../backend/test/helpers/pinned-directory';
import type { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { clearUnverifiedDrepNames } from '../governance-core/drep/unverified-drep-name';
import {
  DREP_NAMES_KEY,
  DREP_NAMES_TTL_SECONDS,
  type RecoveredDrepName,
} from '../governance-core/governance/drep-names';
import type { ChainCache } from '../governance-core/governance/gateway-actions';
import { DrepNames } from './drep-names';

const id = (letter: string, form: 'key' | 'script' = 'key') =>
  drepCredential(letter.repeat(56), form);
const document = (givenName: string) =>
  Buffer.from(JSON.stringify({ body: { givenName, motivations: 'secret' } }));
const cid = (letter: string) => 'Qm' + letter.repeat(44);
const failedRead = { code: 'HTTP_RESPONSE_ERROR' };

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
      error: failedRead,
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

let gateway: ReturnType<typeof pinnedDirectoryGateway>;
const fetch = vi.fn<(url: string) => Promise<Buffer>>();
const values = new Map<string, unknown>();
const cache = {
  get: vi.fn((key: string) => Promise.resolve(values.get(key) ?? null)),
  set: vi.fn<ChainCache['set']>((key, value) =>
    Promise.resolve(void values.set(key, value)),
  ),
};
const names = () =>
  (values.get(DREP_NAMES_KEY) as RecoveredDrepName[] | undefined)?.map(
    ({ name }) => name,
  );
const serve = (input: PinnedRowInput[]) =>
  gateway.readGatewayGovernance.mockImplementation(
    pinnedDirectoryGateway(input).readGatewayGovernance,
  );
const job = (network = 'preview') =>
  new DrepNames(
    new ConfigService({ CARDANO_NETWORK: network }),
    gateway as unknown as BlockfrostService,
    { fetch } as unknown as MetadataFetcher,
    cache as unknown as ChainCache,
  );

beforeEach(() => {
  vi.stubEnv('CARDANO_NETWORK', undefined);
  vi.useFakeTimers({ toFake: ['Date'] });
  clearUnverifiedDrepNames();
  values.clear();
  vi.clearAllMocks();
  gateway = pinnedDirectoryGateway(rows);
  fetch.mockImplementation((url) =>
    Promise.resolve(url.startsWith('ipfs:') ? recovered : changed),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('lists only the DReps the gateway could not name, without their documents', async () => {
  await expect(job().process()).resolves.toEqual({
    unnamed: 2,
    recovered: 2,
  });
  const list = values.get(DREP_NAMES_KEY) as RecoveredDrepName[];
  expect(new Map(list.map((entry) => [entry.hit.id, entry]))).toEqual(
    new Map([
      [
        id('a'),
        expect.objectContaining({ name: 'blockjock drep', amount: '10' }),
      ],
      [
        id('b', 'script'),
        expect.objectContaining({ name: 'everstake drep', amount: '30' }),
      ],
    ]),
  );
  expect(list.find(({ hit }) => hit.id === id('b', 'script')).hit).toEqual({
    type: 'drep',
    id: id('b', 'script'),
    credential: 'script',
    status: 'inactive',
    title: null,
    metadata_status: 'missing',
  });
  expect(JSON.stringify(list)).not.toContain('secret');
  expect(cache.set.mock.lastCall[2]).toBe(DREP_NAMES_TTL_SECONDS);
});

it('walks every page of the directory', async () => {
  serve(
    Array.from({ length: 130 }, (_, i) => ({
      ...rows[0],
      drep_id: drepCredential(i.toString(16).padStart(56, '0')),
    })),
  );
  await expect(job().process()).resolves.toEqual({
    unnamed: 130,
    recovered: 130,
  });
});

it('fails and keeps the last list when a directory page cannot be read', async () => {
  await job().process();
  gateway.readGatewayGovernance.mockRejectedValue(new Error('timeout'));
  await expect(job().process()).rejects.toThrow(
    'The DRep directory is unavailable.',
  );
  expect(names()).toEqual(
    expect.arrayContaining(['blockjock drep', 'everstake drep']),
  );
});

it('reads the directory again on the next attempt after a failure', async () => {
  gateway.readGatewayGovernance.mockRejectedValueOnce(new Error('timeout'));
  const names = job();
  await expect(names.process()).rejects.toThrow();
  await expect(names.process()).resolves.toMatchObject({ recovered: 2 });
});

it('fails when the list cannot be saved', async () => {
  cache.set.mockRejectedValueOnce(new Error('redis down'));
  await expect(job().process()).rejects.toThrow('redis down');
});

it('keeps a name while its document cannot be read, until the DRep registers another', async () => {
  await job().process();
  fetch.mockRejectedValue(new Error('IPFS gateway down'));
  serve([{ ...rows[0], active: false }]);
  // Another pod runs it: what is known comes from Redis, not from this process.
  await job().process();
  expect(values.get(DREP_NAMES_KEY)).toMatchObject([
    { name: 'blockjock drep', hit: { id: id('a'), status: 'inactive' } },
  ]);
  serve([
    {
      ...rows[0],
      metadata: {
        url: `ipfs://${cid('b')}`,
        hash: '2'.repeat(64),
        json_metadata: null,
        error: failedRead,
      },
    },
  ]);
  await job().process();
  expect(names()).toEqual([]);
});

it('does nothing on a network without a directory', async () => {
  await expect(job('preprod').process()).resolves.toEqual({
    skipped: 'no-directory',
  });
  expect(cache.set).not.toHaveBeenCalled();
});
