import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ConstitutionTexts as ConstitutionReader } from '../../../backend/src/constitution/constitution-texts.service';
import { ConstitutionTexts1796425000000 } from '../../../backend/src/migrations/1796425000000-ConstitutionTexts';
import type { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ConstitutionTexts } from './constitution-texts';
import {
  GatewayActions,
  type ChainCache,
} from '../governance-core/governance/gateway-actions';
import { interimConstitution } from './shared/constitution/constitution-anchors';

const url =
  process.env.CONSTITUTION_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const fixture = (id: string) =>
  readFileSync(
    join(
      __dirname,
      '../../../backend/src/constitution/fixtures',
      `constitution-${id}.md`,
    ),
  );
const v24 = {
  url: 'ipfs://bafkreieyuknozbtewyurfqoagvplvykadn6a4u6wglupavdz46bbsnnl6e',
  hash: 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
};
const interim = interimConstitution.anchor;
const description = (anchor: { url: string; hash: string }) => ({
  tag: 'NewConstitution',
  contents: [null, { anchor: { url: anchor.url, dataHash: anchor.hash } }],
});

const proposal = (n: number, governance_type: string) => ({
  id: `gov_action${n}`,
  tx_hash: n.toString(16).padStart(64, '0'),
  cert_index: 0,
  governance_type,
  status: null,
  deposit: null,
  return_address: null,
  submitted_epoch: null,
  submitted_at: null,
  expiration: null,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
});
const listed = [
  proposal(1, 'new_constitution'),
  proposal(2, 'new_constitution'),
  proposal(3, 'info_action'),
  proposal(4, 'new_constitution'),
];
const bodies = new Map<string, unknown>([
  [listed[0].tx_hash, description(v24)],
  [listed[1].tx_hash, description(v24)],
  [listed[2].tx_hash, description({ url: 'ipfs://x', hash: 'a'.repeat(64) })],
  [listed[3].tx_hash, { tag: 'other' }],
]);

describe.skipIf(!url)('constitution texts kept in Postgres', () => {
  const schema = `constitution_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const fetch = vi.fn<(url: string) => Promise<Buffer>>();
  const page = () =>
    Promise.resolve({
      data: listed,
      epoch: 600,
      updated_at: '2026-01-01T00:00:00Z',
      next_cursor: null,
    });
  const chain = {
    readGatewayGovernance: vi.fn(page),
    getProposal: vi.fn((hash: string) =>
      Promise.resolve({ governance_description: bodies.get(hash) }),
    ),
  };
  const cached = new Map<string, unknown>();
  const cache: ChainCache = {
    get: <T>(key: string) => Promise.resolve((cached.get(key) ?? null) as T),
    set: (key, value) => Promise.resolve(void cached.set(key, value)),
  };
  /** The queue's job, with the backend reader that serves what it keeps. */
  const texts = (on: DataSource = db) => {
    const job = new ConstitutionTexts(
      on,
      new ConfigService({
        IPFS_GATEWAY_URL: 'https://ipfs.2lovelaces.com/cid',
      }),
      { fetch } as unknown as MetadataFetcher,
      new GatewayActions(
        chain as unknown as BlockfrostService,
        cache,
        {} as MetadataFetcher,
      ),
    );
    const reader = new ConstitutionReader(on);
    return {
      refresh: () => job.process(),
      read: (anchor: typeof v24) => reader.read(anchor),
    };
  };
  const row = async (hash: string) =>
    (
      await db.query<
        {
          text_check: string | null;
          has_body: boolean;
          source_host: string | null;
          attempts: number;
          wait: number | null;
        }[]
      >(
        `SELECT text_check, body IS NOT NULL AS has_body, source_host, attempts,
           round(extract(epoch FROM next_attempt_at - clock_timestamp()) / 60)::int AS wait
         FROM constitution_texts WHERE anchor_hash = $1`,
        [hash],
      )
    )[0];
  const due = () =>
    db.query(`UPDATE constitution_texts SET next_attempt_at = now() - interval '1 second'
      WHERE next_attempt_at IS NOT NULL`);

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    await new ConstitutionTexts1796425000000().up(runner);
    await runner.release();
  });
  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin?.destroy();
  });
  beforeEach(async () => {
    fetch.mockReset();
    cached.clear();
    chain.getProposal.mockClear();
    chain.readGatewayGovernance.mockReset().mockImplementation(page);
    await db.query('TRUNCATE constitution_texts');
  });

  it('fetches each anchor once, keeps the checked bytes and never fetches a match again', async () => {
    fetch.mockImplementation((address) =>
      Promise.resolve(fixture(address === v24.url ? '2.4' : 'interim')),
    );
    const service = texts();
    expect(await service.refresh()).toEqual({
      due: 2,
      matched: 2,
      mismatched: 0,
    });
    expect(fetch.mock.calls.map(([address]) => address).sort()).toEqual(
      [interim.url, v24.url].sort(),
    );
    expect(await row(v24.hash)).toEqual({
      text_check: 'match',
      has_body: true,
      source_host: 'ipfs.2lovelaces.com',
      attempts: 1,
      wait: null,
    });
    const [stored] = await db.query<{ body: Buffer }[]>(
      'SELECT body FROM constitution_texts WHERE anchor_hash = $1',
      [v24.hash],
    );
    expect(stored.body.equals(fixture('2.4'))).toBe(true);

    await due();
    const nothingDue = { due: 0, matched: 0, mismatched: 0 };
    expect(await service.refresh()).toEqual(nothingDue);
    expect(await texts().refresh()).toEqual(nothingDue);
    expect(fetch).toHaveBeenCalledTimes(2);

    const first = await service.read(v24);
    expect(first).toMatchObject({
      textCheck: 'match',
      textSource: 'ipfs.2lovelaces.com',
      text: {
        parts: expect.arrayContaining([
          expect.objectContaining({ label: 'Article IV' }),
        ]),
      },
    });
    const query = vi.spyOn(db, 'query');
    expect(await service.read(v24)).toBe(first);
    expect(query).not.toHaveBeenCalled();
    query.mockRestore();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps a mismatched text with its check and retries it until it matches', async () => {
    const tampered = Buffer.from(fixture('2.4'));
    tampered[100] ^= 1;
    fetch.mockImplementation((address) =>
      Promise.resolve(address === v24.url ? tampered : fixture('interim')),
    );
    const service = texts();
    expect(await service.refresh()).toEqual({
      due: 2,
      matched: 1,
      mismatched: 1,
    });
    expect(await row(v24.hash)).toMatchObject({
      text_check: 'mismatch',
      has_body: true,
      wait: 1,
    });
    expect(await service.read(v24)).toMatchObject({
      textCheck: 'mismatch',
      text: { title: 'CARDANO BLOCKCHAIN ECOSYSTEM CONSTITUTION' },
    });

    fetch.mockRejectedValue(new Error('gateway down'));
    await due();
    await expect(service.refresh()).rejects.toThrow('gateway down');
    expect(await row(v24.hash)).toMatchObject({
      text_check: 'mismatch',
      has_body: true,
      attempts: 2,
      wait: 2,
    });

    fetch.mockResolvedValue(fixture('2.4'));
    await due();
    await service.refresh();
    expect(await row(v24.hash)).toMatchObject({
      text_check: 'match',
      wait: null,
      attempts: 3,
    });
    expect(await service.read(v24)).toMatchObject({ textCheck: 'match' });
  });

  it('parses a kept text once, for concurrent readers too, until its bytes change', async () => {
    const tampered = Buffer.from(fixture('2.4'));
    tampered[100] ^= 1;
    fetch.mockImplementation((address) =>
      Promise.resolve(address === v24.url ? tampered : fixture('interim')),
    );
    const service = texts();
    await service.refresh();
    const [first, second] = await Promise.all([
      service.read(v24),
      service.read(v24),
    ]);
    expect(first).toMatchObject({ textCheck: 'mismatch' });
    expect(second).toBe(first);
    expect(await service.read(v24)).toBe(first);

    fetch.mockResolvedValue(fixture('2.4'));
    await due();
    await service.refresh();
    const matched = await service.read(v24);
    expect(matched).not.toBe(first);
    expect(matched).toMatchObject({ textCheck: 'match' });
    const cold = texts();
    const [a, b] = await Promise.all([cold.read(interim), cold.read(interim)]);
    expect(a).toMatchObject({ textCheck: 'match' });
    expect(b).toBe(a);
  });

  it('fails the run for a text it could not fetch, after the rest of the batch', async () => {
    fetch.mockImplementation((address) =>
      address === interim.url
        ? Promise.resolve(fixture('interim'))
        : Promise.reject(new Error('gateway down')),
    );
    await expect(texts().refresh()).rejects.toThrow(
      '1 of 2 constitution texts could not be fetched (gateway down). 1 matched, 0 mismatched.',
    );
    expect(await row(interim.hash)).toMatchObject({ text_check: 'match' });
    expect(await row(v24.hash)).toMatchObject({
      text_check: 'unreachable',
      attempts: 1,
    });
  });

  it('answers unreachable while the gateway fails, backs off, and a later run fills the text in', async () => {
    fetch.mockRejectedValue(new Error('gateway down'));
    const service = texts();
    expect(await service.read(v24)).toEqual({
      textCheck: 'unreachable',
      textSource: null,
      text: null,
    });
    await expect(service.refresh()).rejects.toThrow('2 of 2');
    expect(await row(v24.hash)).toEqual({
      text_check: 'unreachable',
      has_body: false,
      source_host: null,
      attempts: 1,
      wait: 1,
    });
    expect(await service.read(v24)).toEqual({
      textCheck: 'unreachable',
      textSource: null,
      text: null,
    });

    await service.refresh();
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const wait of [2, 4, 8, 16, 32, 64, 128, 256, 360, 360]) {
      await due();
      await expect(service.refresh()).rejects.toThrow('2 of 2');
      expect((await row(v24.hash)).wait).toBe(wait);
    }

    fetch.mockImplementation((address) =>
      Promise.resolve(fixture(address === v24.url ? '2.4' : 'interim')),
    );
    await due();
    await service.refresh();
    expect(await service.read(v24)).toMatchObject({
      textCheck: 'match',
      textSource: 'ipfs.2lovelaces.com',
    });
  });

  it('lets one of two concurrent runs fetch each anchor', async () => {
    fetch.mockImplementation(
      (address) =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve(fixture(address === v24.url ? '2.4' : 'interim')),
            50,
          ),
        ),
    );
    await Promise.all([texts().refresh(), texts().refresh()]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fails a run that cannot reach the database', async () => {
    const broken = {
      query: vi.fn().mockRejectedValue(new Error('db down')),
    } as unknown as DataSource;
    await expect(texts(broken).refresh()).rejects.toThrow('db down');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the bodies of new-constitution actions only', async () => {
    fetch.mockImplementation((address) =>
      Promise.resolve(fixture(address === v24.url ? '2.4' : 'interim')),
    );
    await texts().refresh();
    await texts().refresh();
    expect(chain.readGatewayGovernance).toHaveBeenCalledWith(
      'proposals',
      expect.objectContaining({ type: 'new_constitution' }),
    );
    // Runs a minute apart share the action list the API also caches.
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    // A body never changes, so each is read from the gateway once.
    expect(chain.getProposal.mock.calls.map(([hash]) => hash)).toEqual(
      [0, 1, 3].map((n) => listed[n].tx_hash),
    );
  });

  it('still refreshes kept anchors when the gateway cannot list actions, then fails the run', async () => {
    fetch.mockImplementation((address) =>
      Promise.resolve(fixture(address === v24.url ? '2.4' : 'interim')),
    );
    await db.query(
      `INSERT INTO constitution_texts (anchor_hash, anchor_url) VALUES ($1, $2)`,
      [v24.hash, v24.url],
    );
    chain.readGatewayGovernance.mockRejectedValue(new Error('timed out'));
    await expect(texts().refresh()).rejects.toThrow(
      /constitution actions could not be read \(.*timed out.*\)\. 2 matched, 0 mismatched\./,
    );
    expect(await row(v24.hash)).toMatchObject({ text_check: 'match' });
  });

  it('keeps the anchors it could read when one action cannot be read', async () => {
    fetch.mockImplementation((address) =>
      Promise.resolve(fixture(address === v24.url ? '2.4' : 'interim')),
    );
    chain.getProposal.mockRejectedValueOnce(new Error('status 503'));
    await expect(texts().refresh()).rejects.toThrow('status 503');
    expect(await row(v24.hash)).toMatchObject({ text_check: 'match' });
  });

  it('rolls the table back and forward', async () => {
    const runner = db.createQueryRunner();
    try {
      await new ConstitutionTexts1796425000000().down(runner);
      expect(await runner.hasTable('constitution_texts')).toBe(false);
      await new ConstitutionTexts1796425000000().up(runner);
      expect(await runner.hasTable('constitution_texts')).toBe(true);
    } finally {
      await runner.release();
    }
  });

  it('refuses a stored row that contradicts its check', async () => {
    await expect(
      db.query(
        `INSERT INTO constitution_texts (anchor_hash, anchor_url, text_check) VALUES ($1, 'ipfs://x', 'match')`,
        [v24.hash],
      ),
    ).rejects.toThrow(/constitution_texts_kept_body/);
    await expect(
      db.query(
        `INSERT INTO constitution_texts (anchor_hash, anchor_url, text_check, body, source_host, fetched_at)
         VALUES ($1, 'ipfs://x', 'match', '\\x00', 'h', now())`,
        [v24.hash],
      ),
    ).rejects.toThrow(/constitution_texts_match_final/);
  });
});
