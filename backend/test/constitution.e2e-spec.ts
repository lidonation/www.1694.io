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
import { ConstitutionController } from '../src/constitution/constitution.controller';
import { ConstitutionService } from '../src/constitution/constitution.service';
import { ConstitutionLedgerService } from '../src/constitution/constitution-ledger.service';
import { ConstitutionTexts } from '../src/constitution/constitution-texts.service';
import type {
  ConstitutionHistory,
  ConstitutionVersionWithText,
} from '../src/constitution/constitution.types';
import { MetadataFetcher } from '../src/drep/metadata-fetcher';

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
) => ({
  tx_hash: hash,
  cert_index: 0,
  submission_epoch: epoch,
  block_time: new Date('2026-01-01'),
  ratified_epoch: null,
  enacted_epoch: enactedEpoch,
  expiration_epoch: epoch + 7,
  expired_epoch: null,
  dropped_epoch: null,
  governance_description: {
    tag: 'NewConstitution',
    contents: [null, { anchor: { url: 'ipfs://document', dataHash: hash } }],
  },
});

type StoredText = {
  text_check: string;
  fetched_at: string | null;
  body: Buffer | null;
  source_host: string | null;
};

async function startApp(
  rows: unknown[],
  hash: string | null,
  texts: Record<string, StoredText> = {},
) {
  const query = vi.fn((sql: string, params?: unknown[]) =>
    Promise.resolve(
      sql.startsWith('SELECT text_check')
        ? [texts[params?.[0] as string]].filter(Boolean)
        : rows,
    ),
  );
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
      ConstitutionLedgerService,
      ConstitutionTexts,
      { provide: MetadataFetcher, useValue: { fetch } },
      { provide: getDataSourceToken(), useValue: { query } },
    ],
  })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        CARDANO_API_URL:
          'http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local/api/v0',
        BLOCKFROST_NETWORK_URL: 'https://cardano-mainnet.blockfrost.io/api/v0',
      }),
    )
    .overrideProvider(HttpService)
    .useValue({ axiosRef: { post } })
    .compile();
  // The text job's own runs are covered by its SQL tests; the route only reads.
  vi.spyOn(module.get(ConstitutionTexts), 'refresh').mockResolvedValue();
  app = module.createNestApplication();
  await app.init();
  return { server: app.getHttpServer() as Server, query, post, fetch };
}

async function start(rows: unknown[], hash: string | null) {
  const { server, query, post } = await startApp(rows, hash);
  const response = await request(server).get('/constitution').expect(200);
  return { body: response.body as ConstitutionHistory, query, post };
}

it('serves the Preview interim version when the index is empty', async () => {
  const { body, query, post } = await start([], genesis);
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
  expect(query).toHaveBeenCalledOnce();
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining("WHERE governance_type = 'new_constitution'"),
  );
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
