import { HttpModule, HttpService } from '@nestjs/axios';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { ConstitutionController } from '../src/constitution/constitution.controller';
import { ConstitutionService } from '../src/constitution/constitution.service';
import { ConstitutionLedgerService } from '../src/constitution/constitution-ledger.service';
import type { ConstitutionHistory } from '../src/constitution/constitution.types';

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

async function start(rows: unknown[], hash: string | null) {
  const query = vi.fn().mockResolvedValue(rows);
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
  app = module.createNestApplication();
  await app.init();
  const response = await request(app.getHttpServer() as Server)
    .get('/constitution')
    .expect(200);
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
