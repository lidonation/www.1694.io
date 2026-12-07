import { HttpModule, HttpService } from '@nestjs/axios';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConstitutionComparisons } from '../src/constitution/constitution-comparisons.service';
import type {
  ConstitutionComparison,
  ConstitutionComparisonResponse,
} from '../src/constitution/constitution-comparison.types';
import { ConstitutionController } from '../src/constitution/constitution.controller';
import { ConstitutionService } from '../src/constitution/constitution.service';
import { ConstitutionLedgerService } from '../src/constitution/constitution-ledger.service';
import { ConstitutionTexts } from '../src/constitution/constitution-texts.service';
import type {
  ConstitutionHistory,
  ConstitutionVersionWithText,
} from '../src/constitution/constitution.types';
import { MetadataFetcher } from '../src/drep/metadata-fetcher';
import {
  GatewayActions,
  type GatewayAction,
} from '../src/governance/gateway-actions';
import { canonicalActionId } from '../src/proposals/proposal-votes.service';

let app: INestApplication | undefined;
afterEach(async () => {
  await app?.close();
});

const genesis =
  'ca41a91f399259bcefe57f9858e91f6d00e1a38d6d9c63d4052914ea7bd70cb2';
const guardrails = 'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64';
const previewDocument =
  '5360042a33c17f07ddf8f5f86ab6ddbc1c622433fa9e5468c18faea038b3e931';
const proposal = (
  hash: string,
  epoch: number,
  enactedEpoch: number | null,
): ChainAction => ({
  id: `${hash}#0`,
  tx_hash: hash,
  cert_index: 0,
  governance_type: 'new_constitution',
  status: null,
  deposit: '100000000000',
  return_address: null,
  submitted_epoch: epoch,
  submitted_at: '2026-01-01T00:00:00.000Z',
  expiration: epoch + 7,
  ratified_epoch: null,
  enacted_epoch: enactedEpoch,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'ipfs://document',
  anchor_hash: hash,
  description: {
    tag: 'NewConstitution',
    contents: [null, { anchor: { url: 'ipfs://document', dataHash: hash } }],
  },
});

type ChainAction = GatewayAction & { description: unknown };

type StoredText = {
  text_check: string;
  fetched_at: string | null;
  body: Buffer | null;
  source_host: string | null;
};

async function startApp(
  actions: ChainAction[],
  hash: string | null,
  texts: Record<string, StoredText> = {},
) {
  const comparisons = new Map<string, ConstitutionComparison>();
  const query = vi.fn((sql: string, params: string[] = []) => {
    if (sql.startsWith('SELECT text_check')) {
      const text = texts[params[0]];
      return Promise.resolve(text ? [text] : []);
    }
    if (sql.startsWith('SELECT result FROM constitution_comparisons')) {
      const result = comparisons.get(`${params[0]}:${params[1]}`);
      return Promise.resolve(result ? [{ result }] : []);
    }
    if (sql.startsWith('INSERT INTO constitution_comparisons')) {
      comparisons.set(
        `${params[0]}:${params[1]}`,
        JSON.parse(params[3]) as ConstitutionComparison,
      );
      return Promise.resolve([]);
    }
    return Promise.resolve([]);
  });
  const gateway = {
    snapshot: vi.fn(() =>
      Promise.resolve({
        actions,
        byRef: new Map(actions.map((a) => [a.id, a])),
        updatedAt: new Date().toISOString(),
        epoch: 1510,
      }),
    ),
    description: vi.fn((a: ChainAction) => Promise.resolve(a.description)),
  };
  const fetch = vi.fn();
  const post = hash
    ? vi.fn().mockResolvedValue({
        data: {
          jsonrpc: '2.0',
          id: 'constitution',
          result: {
            metadata: { url: 'ipfs://ledger-target', hash },
            guardrails: { hash: guardrails },
          },
        },
      })
    : vi.fn().mockRejectedValue(new Error('ledger offline'));
  const module = await Test.createTestingModule({
    imports: [ConfigModule, HttpModule],
    controllers: [ConstitutionController],
    providers: [
      ConstitutionService,
      ConstitutionComparisons,
      ConstitutionLedgerService,
      ConstitutionTexts,
      { provide: MetadataFetcher, useValue: { fetch } },
      { provide: GatewayActions, useValue: gateway },
      {
        provide: getDataSourceToken(),
        useValue: {
          query,
          transaction: (
            _: string,
            cb: (c: { query: typeof query }) => unknown,
          ) => cb({ query }),
        },
      },
    ],
  })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        CARDANO_API_URL:
          'http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local/api/v0',
      }),
    )
    .overrideProvider(HttpService)
    .useValue({ axiosRef: { post } })
    .compile();
  // The text job's own runs are covered by its SQL tests; the route only reads.
  vi.spyOn(module.get(ConstitutionTexts), 'refresh').mockResolvedValue();
  app = module.createNestApplication();
  await app.init();
  return {
    server: app.getHttpServer() as Server,
    query,
    gateway,
    post,
    fetch,
    comparisons,
  };
}

async function start(actions: ChainAction[], hash: string | null) {
  const { server, query, gateway, post } = await startApp(actions, hash);
  const response = await request(server).get('/constitution').expect(200);
  return { body: response.body as ConstitutionHistory, query, gateway, post };
}

it('serves the Preview interim version when the index is empty', async () => {
  const { body, query, gateway, post } = await start([], genesis);
  expect(body).toMatchObject({
    network: 'preview',
    ledgerStatus: 'matched',
    inForceVersionId: 'interim',
    versions: [
      {
        id: 'interim',
        status: 'in_force',
        actionId: null,
        enteredForceEpoch: 646,
      },
    ],
  });
  expect(gateway.snapshot).toHaveBeenCalledOnce();
  expect(gateway.description).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledWith(
    'https://preview.koios.rest/api/v1/ogmios',
    expect.objectContaining({ method: 'queryLedgerState/constitution' }),
    expect.objectContaining({ timeout: 3000, maxRedirects: 0 }),
  );
});

it('returns newest first without inventing a current version during a ledger outage', async () => {
  const { body } = await start(
    [
      proposal(previewDocument, 1499, 1501),
      proposal('a'.repeat(64), 1502, null),
    ],
    null,
  );
  expect(body).toMatchObject({
    network: 'preview',
    ledgerStatus: 'unavailable',
    inForceVersionId: null,
    ledgerConstitution: null,
  });
  expect(body.versions.map((v) => v.status)).toEqual([
    'proposed',
    'unknown',
    'replaced',
  ]);
  expect(body.versions[0].submittedEpoch).toBe(1502);
});

describe('GET /constitution/versions/:id', () => {
  const interim = readFileSync(
    join(__dirname, '../src/constitution/fixtures/constitution-interim.md'),
  );

  it('returns the version with its checked text in parts, sections and blocks', async () => {
    const { server, fetch } = await startApp([], genesis, {
      [genesis]: {
        text_check: 'match',
        fetched_at: '2026-12-06 10:00:00.123456+00',
        body: interim,
        source_host: 'ipfs.2lovelaces.com',
      },
    });
    const response = await request(server)
      .get('/constitution/versions/interim')
      .expect(200);
    const version = response.body as ConstitutionVersionWithText;
    expect(version).toMatchObject({
      id: 'interim',
      name: 'Interim Constitution',
      status: 'in_force',
      anchor: { hash: genesis },
      guardrailsScriptHash: guardrails,
      textCheck: 'match',
      textSource: 'ipfs.2lovelaces.com',
      text: { title: 'CARDANO BLOCKCHAIN ECOSYSTEM INTERIM CONSTITUTION' },
    });
    expect(version.text?.parts.map((p) => p.label)).toEqual([
      'Introductory notes',
      'Preamble',
      ...['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].map(
        (n) => `Article ${n}`,
      ),
      'Appendix I',
      'Appendix II',
    ]);
    expect(version.text?.parts[2].sections[0]).toMatchObject({
      slug: 'article-i-section-1',
      title: 'Section 1',
      blocks: [{ type: 'paragraph' }],
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('still returns a mismatched text with that check', async () => {
    const tampered = Buffer.from(interim);
    tampered[0] ^= 1;
    const { server } = await startApp([], genesis, {
      [genesis]: {
        text_check: 'mismatch',
        fetched_at: '2026-12-06 10:00:00.123456+00',
        body: tampered,
        source_host: 'ipfs.2lovelaces.com',
      },
    });
    const response = await request(server)
      .get('/constitution/versions/interim')
      .expect(200);
    expect(response.body as ConstitutionVersionWithText).toMatchObject({
      textCheck: 'mismatch',
      text: { parts: expect.any(Array) },
    });
  });

  it('answers 200 with no text when the text could not be fetched', async () => {
    const { server, fetch } = await startApp(
      [proposal(previewDocument, 1499, 1501)],
      null,
      {
        [genesis]: {
          text_check: 'unreachable',
          fetched_at: null,
          body: null,
          source_host: null,
        },
      },
    );
    const history = await request(server).get('/constitution').expect(200);
    const ids = (history.body as ConstitutionHistory).versions.map((v) => v.id);
    expect(ids).toHaveLength(2);
    for (const id of ids) {
      const response = await request(server)
        .get(`/constitution/versions/${encodeURIComponent(id)}`)
        .expect(200);
      expect(response.body as ConstitutionVersionWithText).toMatchObject({
        id,
        textCheck: 'unreachable',
        textSource: null,
        text: null,
      });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown version', async () => {
    const { server } = await startApp([], genesis);
    await request(server).get('/constitution/versions/9.9').expect(404);
    await request(server).get('/constitution/versions/').expect(404);
  });
});

describe('GET /constitution/compare', () => {
  const id = canonicalActionId(`${previewDocument}#0`);
  const pair = { from: 'interim', to: id };
  const stored = (text: string, text_check = 'match'): StoredText => ({
    body: Buffer.from(`## ARTICLE I\n\n### Section 1\n\n${text}`),
    text_check,
    source_host: 'ipfs.2lovelaces.com',
    fetched_at:
      text_check === 'match'
        ? '2026-01-02 00:00:00+00'
        : '2026-01-01 00:00:00+00',
  });

  it('identifies same, unavailable, and unknown versions without fetching text', async () => {
    const { server, fetch } = await startApp(
      [proposal(previewDocument, 1499, 1501)],
      genesis,
    );
    const get = () => request(server).get('/constitution/compare');
    const same = await get()
      .query({ from: 'interim', to: 'interim' })
      .expect(200);
    expect(same.body).toMatchObject({ state: 'same_version', changeCount: 0 });
    const missing = await get().query(pair).expect(200);
    expect(missing.body).toMatchObject({
      state: 'unavailable',
      unavailable: ['from', 'to'],
      changeCount: 0,
      from: {
        id: 'interim',
        anchor: { hash: genesis },
        textCheck: 'unreachable',
      },
    });
    await get()
      .query({ ...pair, to: 'unknown' })
      .expect(404);
    await get().query({ from: 'interim' }).expect(400);
    await get()
      .query({ ...pair, from: ['interim', id] })
      .expect(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns both hashes and no differences when only punctuation or case changed', async () => {
    const { server } = await startApp(
      [proposal(previewDocument, 1499, 1501)],
      genesis,
      {
        [genesis]: stored('Same words!'),
        [previewDocument]: stored('same WORDS'),
      },
    );
    const response = await request(server)
      .get('/constitution/compare')
      .query(pair)
      .expect(200);
    expect(response.body).toMatchObject({
      state: 'no_differences',
      changeCount: 0,
      from: { anchor: { hash: genesis } },
      to: { anchor: { hash: previewDocument } },
    });
  });

  it('keeps verified pairs and never caches a mismatch', async () => {
    const texts = {
      [genesis]: stored('Please start with red or blue today on the network'),
      [previewDocument]: stored(
        'Please start with pink or gold today on the network',
        'mismatch',
      ),
    };
    const { server, comparisons } = await startApp(
      [proposal(previewDocument, 1499, 1501)],
      genesis,
      texts,
    );
    const get = () =>
      request(server).get('/constitution/compare').query(pair).expect(200);
    const mismatch = await get();
    expect(mismatch.body).toMatchObject({
      state: 'compared',
      to: { textCheck: 'mismatch' },
      changeCount: 1,
    });
    expect(comparisons.size).toBe(0);
    texts[previewDocument] = stored(
      'Please start with pink or gold today on the network',
    );
    const match = await get();
    expect(match.body).toMatchObject({
      state: 'compared',
      to: { textCheck: 'match' },
      changeCount: 1,
    });
    expect(
      (match.body as ConstitutionComparisonResponse).sections[0].blocks[0].runs,
    ).toContainEqual({
      kind: 'added',
      text: 'pink or gold',
      changeNumber: 1,
    });
    expect(comparisons.size).toBe(1);
    expect((await get()).body).toEqual(match.body);
  });
});
