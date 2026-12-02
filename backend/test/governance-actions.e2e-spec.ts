import { afterAll, beforeAll, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import type { Server } from 'node:http';
import { randomBytes } from 'node:crypto';
import { bech32 } from 'bech32';
import request from 'supertest';
import { createRequire } from 'node:module';
// Match TypeORM's require-based entity globs, rather than loading duplicate Vite classes.
const require = createRequire(__filename);
const { AppModule } =
  require('../src/app.module') as typeof import('../src/app.module');
const { BlockfrostService } =
  require('../src/blockfrost/blockfrost.service') as typeof import('../src/blockfrost/blockfrost.service');
import type { GovernanceActionsPage } from '../src/governance-actions/governance-actions.types';

let app: INestApplication;
let db: DataSource;
const hash = randomBytes(32).toString('hex');
const id = bech32.encode(
  'gov_action',
  bech32.toWords(Buffer.concat([Buffer.from(hash, 'hex'), Buffer.from([0])])),
  120,
);
const title = `Isolated list acceptance ${hash}`;
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(BlockfrostService)
    .useValue({ getLatestBlock: () => Promise.resolve({ epoch: 100 }) })
    .compile();
  app = module.createNestApplication({ logger: ['error'] });
  await app.init();
  db = module.get(DataSource);
  await db.query(
    `INSERT INTO proposals(id,tx_hash,cert_index,governance_type,submission_epoch,block_time,expiration_epoch,withdrawal_total_lovelace)
    VALUES($1,$2,0,'treasury_withdrawals',99,'2026-01-01T12:00:00Z',103,9007199254740993)`,
    [id, hash],
  );
  await db.query(
    `INSERT INTO proposal_metadata(proposal_id,version,json_metadata,anchor_check) VALUES($1,'v1',$2::jsonb,'match')`,
    [id, JSON.stringify({ body: { title } })],
  );
}, 60_000);
afterAll(async () => {
  if (db?.isInitialized)
    await db.query('DELETE FROM proposals WHERE id=$1', [id]);
  await app?.close();
});
it('serves the real registered list route against migrated tables without changing the legacy search', async () => {
  const http = () => request(app.getHttpServer() as Server);
  const result = await http()
    .get('/governance-actions')
    .query({
      q: title,
      type: 'treasury-withdrawal',
      status: 'voting',
      sort: 'withdrawal',
    })
    .expect(200);
  const page = result.body as GovernanceActionsPage;
  expect(page).toMatchObject({
    totalItems: 1,
    currentPage: 1,
    itemsPerPage: 10,
    totalPages: 1,
    chainEpoch: 100,
  });
  expect(page.data[0]).toMatchObject({
    id,
    txHash: hash,
    certIndex: 0,
    title,
    type: 'treasury-withdrawal',
    status: 'voting',
    statusEpoch: 103,
    submissionEpoch: 99,
    submissionDate: '2026-01-01T12:00:00.000Z',
    withdrawalTotalLovelace: '9007199254740993',
    group: null,
    cycle: null,
    isMandate: null,
  });
  const legacy = await http()
    .get('/proposals')
    .query({ query: hash })
    .expect(200);
  expect(legacy.body).toEqual(
    expect.arrayContaining([expect.objectContaining({ id })]),
  );
  await http().get('/proposals?query=').expect(200);
});
