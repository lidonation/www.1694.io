import { afterAll, beforeAll, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createRequire } from 'node:module';
import type { Server } from 'node:http';
import lists from '../src/funding-groups/data/proposal-lists-2026-11-19.json';
import type {
  ActionSnapshot,
  GatewayAction,
} from '../src/governance/gateway-actions';
import { idReads } from './gateway-actions.fake';
const require = createRequire(__filename);
const { AppModule } =
  require('../src/app.module') as typeof import('../src/app.module');
const { GatewayActions } =
  require('../src/governance/gateway-actions') as typeof import('../src/governance/gateway-actions');

const MANDATE_TX =
  'e14de8d9dc4f4ddf3fe9250a8a926e20f10e99b86bd0610b77d7a054981591ee';
const ledger = new Map<string, GatewayAction>();
const snapshot = (): Promise<ActionSnapshot> =>
  Promise.resolve({
    actions: [...ledger.values()],
    byRef: new Map(ledger),
    updatedAt: '2026-11-19T12:00:00.000Z',
    epoch: 600,
  });
const gateway = {
  snapshot,
  ...idReads(snapshot),
  anchor: () => Promise.resolve({ state: null, document: null }),
  knownAnchor: () => Promise.resolve({ state: null, document: null }),
  withdrawals: () => Promise.resolve([]),
  description: () => Promise.resolve(null),
  epochBounds: () => Promise.resolve(new Map()),
  warm: () => Promise.resolve(),
};

let app: INestApplication;
const http = () => request(app.getHttpServer() as Server);
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(GatewayActions)
    .useValue(gateway)
    .compile();
  app = module.createNestApplication({ logger: ['error'] });
  await app.init();
}, 60_000);
afterAll(async () => {
  await app?.close();
});

const readMandates = async (id: string) => {
  const response = await http()
    .get(`/actions-proposals/${encodeURIComponent(id)}`)
    .expect(200);
  const body = response.body as {
    record: {
      id: string;
      group: { slug: string };
      cycle: { slug: string };
      returned: { availability: string; scope: string };
      sources: { readAt: string }[];
      mandateAction: unknown;
    };
  };
  const cycle = await http()
    .get('/funding-groups/intersect/cycles/2025-cardano-budget')
    .expect(200);
  return {
    record: body.record,
    cycleMandate: (cycle.body as { mandateAction: unknown }).mandateAction,
  };
};

it('serves a source-dated proposal with the real registered providers even before its action is on chain (#372)', async () => {
  const id = lists[0].proposalList.rows[0].id;
  const { record, cycleMandate } = await readMandates(id);
  expect(record).toMatchObject({
    id,
    group: { slug: 'intersect' },
    cycle: { slug: '2025-cardano-budget' },
    returned: { availability: 'not attributable', scope: 'cycle' },
    mandateAction: {
      availability: 'not imported',
      id: `${MANDATE_TX}#0`,
    },
  });
  expect(record.sources.every((s) => Boolean(s.readAt))).toBe(true);
  expect(cycleMandate).toEqual(record.mandateAction);
});

it('reads the mandate action from the gateway once the ledger has it', async () => {
  ledger.set(`${MANDATE_TX}#0`, {
    id: 'gov_action_mandate_fixture',
    tx_hash: MANDATE_TX,
    cert_index: 0,
    governance_type: 'info_action',
    status: null,
    deposit: '100000000000',
    return_address: null,
    submitted_epoch: 560,
    submitted_at: '2025-06-01T00:00:00Z',
    expiration: 566,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: 567,
    anchor_url: null,
    anchor_hash: null,
  });
  try {
    const { record, cycleMandate } = await readMandates(
      lists[0].proposalList.rows[0].id,
    );
    expect(record.mandateAction).toMatchObject({
      availability: 'imported',
      action: {
        txHash: MANDATE_TX,
        certIndex: 0,
        status: 'expired',
        actionRef: `${MANDATE_TX}#0`,
        updatedAt: '2026-11-19T12:00:00.000Z',
      },
    });
    expect(cycleMandate).toEqual(record.mandateAction);
  } finally {
    ledger.clear();
  }
});

it('#378 serves source-only records over HTTP and returns 404 for an absent record', async () => {
  const id = lists[0].proposalList.rows[0].id;
  const response = await http()
    .get(`/actions-proposals/records/${encodeURIComponent(id)}`)
    .expect(200);
  expect(response.headers['cache-control']).toBe('public, max-age=60');
  expect((response.body as { record: { id: string } }).record.id).toBe(id);
  await http()
    .get('/actions-proposals/records/absent-source-record')
    .expect(404);
});
