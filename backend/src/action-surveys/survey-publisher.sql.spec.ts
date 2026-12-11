import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Cip179Surveys1796425200000 } from '../migrations/1796425200000-Cip179Surveys';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { RoleVoteWalletWitness1797000001000 } from '../migrations/1797000001000-RoleVoteWalletWitness';
import { RoleVoteBatches1797000000000 } from '../migrations/1797000000000-RoleVoteBatches';
import { RoleVoteSigning1796426200000 } from '../migrations/1796426200000-RoleVoteSigning';
import { RoleSurveyDefinitions1796426300000 } from '../migrations/1796426300000-RoleSurveyDefinitions';
import { ActionSurveys1796425400000 } from '../migrations/1796425400000-ActionSurveys';
import type {
  ActionAnchor,
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import { activeActions, savePin } from './action-survey.store';
import { ActionSurveysService } from './action-surveys.service';
import { SurveyPublisher } from './survey-publisher';

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;
const schema = `test_surveys_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const hash = (n: number) => n.toString(16).padStart(64, '0');
const HOUR = 3_600_000;

const actions = new Map<string, GatewayAction>();
const anchors = new Map<string, ActionAnchor>();
let gatewayDown = false;
let anchorsDown = false;
const outage = () =>
  Promise.reject(
    new ServiceUnavailableException(
      'Governance actions are unavailable (timed out).',
    ),
  );
const gateway = {
  openActions: () =>
    gatewayDown ? outage() : Promise.resolve([...actions.values()]),
  findWithPoint: (ref: string) => {
    if (gatewayDown) return outage();
    const action = actions.get(ref);
    return Promise.resolve(
      action ? { action, updatedAt: new Date().toISOString(), epoch: 9 } : null,
    );
  },
  anchor: (a: GatewayAction) =>
    Promise.resolve(
      anchorsDown
        ? { state: null, document: null }
        : (anchors.get(`${a.tx_hash}#${a.cert_index}`) ?? {
            state: null,
            document: null,
          }),
    ),
  anchorOrThrow: (a: GatewayAction) =>
    anchorsDown
      ? outage()
      : Promise.resolve(
          anchors.get(`${a.tx_hash}#${a.cert_index}`) ?? {
            state: null,
            document: null,
          },
        ),
} as unknown as GatewayActions;

/** An action the gateway lists; the app tables still key their rows by its id. */
async function listAction(
  n: number,
  submittedAt: Date,
  overrides: Partial<GatewayAction> = {},
) {
  const action: GatewayAction = {
    id: String(n),
    tx_hash: hash(n),
    cert_index: 0,
    governance_type: 'info_action',
    status: 'voting_open',
    deposit: '100000000000',
    return_address: null,
    submitted_epoch: 4,
    submitted_at: submittedAt.toISOString(),
    expiration: 10,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: `https://example.org/${n}.json`,
    anchor_hash: hash(1000 + n),
    ...overrides,
  };
  actions.set(`${action.tx_hash}#0`, action);
  await db.query(
    'INSERT INTO proposals (id) VALUES ($1) ON CONFLICT DO NOTHING',
    [action.id],
  );
}

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  // Only the survey tables' foreign keys still name it; nothing reads it.
  await db.query(`CREATE TABLE proposals (id text PRIMARY KEY)`);
  const runner = db.createQueryRunner();
  try {
    await new Cip179Surveys1796425200000().up(runner);
    await new VotingCenterFees1796425300000().up(runner);
    await new RoleVoteSigning1796426200000().up(runner);
    await new RoleVoteBatches1797000000000().up(runner);
    await new RoleVoteWalletWitness1797000001000().up(runner);
    await new ActionSurveys1796425400000().up(runner);
    await new RoleSurveyDefinitions1796426300000().up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

test.skipIf(!url)(
  'waits six hours, respects an earlier pin and retries one ordered batch without rebuilding',
  async () => {
    const wallet = C.PrivateKey.generate_ed25519();
    const paymentAddress = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(wallet.to_public().hash()),
    )
      .to_address()
      .to_bech32();
    const uploads = vi.fn((_document: Buffer) =>
      Promise.resolve({ ipfs_hash: 'b'.repeat(59) }),
    );
    const submit = vi.fn((cbor: string) =>
      Promise.resolve(
        C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex(),
      ),
    );
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const utxos = vi.fn(() =>
      Promise.resolve([
        {
          tx_hash: hash(987),
          output_index: 0,
          address: paymentAddress,
          amount: [{ quantity: '5000000', unit: 'lovelace' }],
        },
      ]),
    );
    // The first funded run finds no spendable input: the batch is deferred, not re-uploaded.
    utxos.mockResolvedValueOnce([]);
    const now = 1_800_000_000;
    const chain = {
      getLatestBlock: () =>
        Promise.resolve({ slot: 10000, epoch: 5, time: now }),
      getEpoch: () => Promise.resolve({ end_time: now + 86_400 }),
      getEpochParameters: () =>
        Promise.resolve({
          min_fee_a: 44,
          min_fee_b: 155381,
          key_deposit: '2000000',
          pool_deposit: '500000000',
          coins_per_utxo_size: 4310,
          max_val_size: 5000,
          max_tx_size: 16384,
        }),
      getAddressUtxos: utxos,
      getTransaction: () => Promise.reject(new NotFoundException()),
      submitTransaction: submit,
    } as unknown as ConstructorParameters<typeof SurveyPublisher>[3];
    const service = new ActionSurveysService(db, chain, gateway);
    const publisher = new SurveyPublisher(
      db,
      {
        get: (name: string) =>
          name.endsWith('ENABLED') ? 'true' : wallet.to_bech32(),
      } as ConstructorParameters<typeof SurveyPublisher>[1],
      { configuredNetworkId: () => 0 } as ConstructorParameters<
        typeof SurveyPublisher
      >[2],
      chain,
      { uploadAttachmentToIPFS: uploads } as unknown as ConstructorParameters<
        typeof SurveyPublisher
      >[4],
      gateway,
    );
    const submittedAt = new Date();
    for (const i of [1, 2, 3, 4]) await listAction(i, submittedAt);
    await db.query(
      `INSERT INTO cip179_index_state VALUES (1,1,9999,$1,now())`,
      [hash(901)],
    );
    await db.query(
      `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,end_epoch,submission_mode,valid)
    VALUES ($1,0,100,$2,0,5,5,'{0,1,2,3}',10,0,true)`,
      [hash(100), hash(101)],
    );
    await db.query(
      `INSERT INTO cip179_questions (survey_tx_hash,survey_index,question_index,spec_version,type_tag,prompt,required,options,option_count,spec)
    VALUES ($1,0,0,5,1,'signal',true,'{No,Abstain,Yes}',3,'{}')`,
      [hash(100)],
    );
    const pin = {
      action: `${hash(1)}#0`,
      survey: { txHash: hash(100), index: 0 },
    };
    await expect(
      service.pin({ ...pin, survey: { ...pin.survey, index: 1 } }, 'reviewer'),
    ).rejects.toMatchObject({ status: 422 });
    await service.pin(pin, 'reviewer');
    expect(await service.read(pin.action)).toMatchObject({
      stakeholder: { source: 'pinned', options: { yes: 2, no: 0, abstain: 1 } },
    });
    await publisher.publish();
    expect(submit).not.toHaveBeenCalled();
    for (const i of [1, 2, 3])
      await listAction(i, new Date(submittedAt.getTime() - 7 * HOUR));
    await expect(service.pin(pin, 'reviewer')).rejects.toMatchObject({
      status: 409,
    });
    await publisher.publish();
    expect(submit).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('No platform inputs can fund'),
    );
    await publisher.publish();
    await publisher.publish();
    expect(uploads).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[0]).toEqual(submit.mock.calls[1]);
    expect(
      C.FixedTransaction.from_hex(submit.mock.calls[0][0])
        .body()
        .ttl_bignum()
        ?.to_str(),
    ).toBe('10300');
    const rows: unknown = await db.query(
      'SELECT proposal_id, survey_index FROM voting_center_survey_definition ORDER BY survey_index',
    );
    expect(rows).toEqual([
      { proposal_id: '2', survey_index: 0 },
      { proposal_id: '3', survey_index: 1 },
    ]);

    // The batch lands, but the index does not count its definitions: never pay again.
    const batch = C.FixedTransaction.from_hex(submit.mock.calls[0][0])
      .transaction_hash()
      .to_hex();
    await db.query(
      `INSERT INTO cip179_payloads (tx_hash,label,slot,block_hash,tx_index,epoch,status,cbor)
    VALUES ($1,17,10050,$2,0,5,'decoded','a0')`,
      [batch, hash(102)],
    );
    for (const index of [0, 1])
      await db.query(
        `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,valid,invalid_reason)
      VALUES ($1,$2,10050,$3,0,5,false,'owner_not_proven')`,
        [batch, index, hash(102)],
      );
    await db.query(`UPDATE cip179_index_state SET slot=10400`);
    await publisher.publish();
    expect(uploads).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(2);

    const legacy = hash(106);
    await listAction(5, new Date(submittedAt.getTime() - 7 * HOUR));
    await db.query(
      `INSERT INTO voting_center_survey_batch VALUES ($1,'',9900,'{}')`,
      [legacy],
    );
    await db.query(
      `INSERT INTO voting_center_survey_definition (proposal_id,tx_hash,survey_index) VALUES ('5',$1,0)`,
      [legacy],
    );
    await db.query(
      `INSERT INTO cip179_payloads (tx_hash,label,slot,block_hash,tx_index,epoch,status,cbor) VALUES ($1,17,9900,$2,0,5,'decoded','a0')`,
      [legacy, hash(102)],
    );
    await db.query(
      `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,end_epoch,submission_mode,valid) VALUES ($1,0,9900,$2,0,5,5,'{0,3}',10,0,true)`,
      [legacy, hash(102)],
    );
    const ref = `${hash(5)}#0`;
    expect(await service.read(ref)).toMatchObject({
      drep: { txHash: legacy },
      spo: null,
      committee: null,
    });
    await publisher.publish();
    expect(submit).toHaveBeenCalledTimes(3);
    const extensionTx = C.FixedTransaction.from_hex(submit.mock.calls[2][0]);
    const extension = extensionTx.transaction_hash().to_hex();
    const roles = extensionTx
      .auxiliary_data()
      .metadata()
      .get(C.BigNum.from_str('17'))
      .as_list()
      .get(1)
      .as_list()
      .get(0)
      .as_map()
      .get_i32(4)
      .as_list();
    expect(
      Array.from({ length: roles.len() }, (_, i) =>
        roles.get(i).as_int().as_i32(),
      ),
    ).toEqual([1, 2]);
    await db.query(
      `INSERT INTO cip179_payloads (tx_hash,label,slot,block_hash,tx_index,epoch,status,cbor) VALUES ($1,17,10060,$2,1,5,'decoded','a0')`,
      [extension, hash(102)],
    );
    await db.query(
      `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,end_epoch,submission_mode,valid) VALUES ($1,0,10060,$2,1,5,5,'{1,2}',10,0,true)`,
      [extension, hash(102)],
    );
    await publisher.publish();
    expect(submit).toHaveBeenCalledTimes(3);
    expect(await service.read(ref)).toMatchObject({
      drep: { txHash: legacy },
      stakeholder: { txHash: legacy },
      spo: { txHash: extension, source: 'platform' },
      committee: { txHash: extension, source: 'platform' },
    });
  },
);

test.skipIf(!url)(
  'holds an action whose matching anchor declares a CIP-179 link, never one whose anchor is unverified or not an object',
  async () => {
    const at = new Date(Date.now() - HOUR);
    for (const n of [9, 10, 11, 12]) await listAction(n, at);
    anchors.set(`${hash(9)}#0`, {
      state: 'match',
      document: { body: 'cip179' },
    });
    anchors.set(`${hash(10)}#0`, {
      state: 'match',
      document: { body: { cip179: { survey: hash(500) } } },
    });
    anchors.set(`${hash(11)}#0`, { state: 'mismatch', document: null });
    const pending = async (n: number) =>
      (await activeActions(db.manager, gateway, 5, `${hash(n)}#0`))[0]
        .anchor_pending;
    expect(await pending(9)).toBe(false);
    expect(await pending(10)).toBe(true);
    expect(await pending(11)).toBe(false);
    expect(await pending(12)).toBe(false);
  },
);

test.skipIf(!url)(
  'an anchor the gateway cannot read fails a strict listing instead of counting as no CIP-179 link',
  async () => {
    await listAction(13, new Date(Date.now() - 7 * HOUR));
    anchors.set(`${hash(13)}#0`, {
      state: 'match',
      document: { body: { cip179: { survey: hash(501) } } },
    });
    const ref = `${hash(13)}#0`;
    anchorsDown = true;
    try {
      expect(
        (await activeActions(db.manager, gateway, 5, ref))[0].anchor_pending,
      ).toBe(false);
      await expect(
        activeActions(db.manager, gateway, 5, ref, { strictAnchors: true }),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      anchorsDown = false;
    }
    expect(
      (
        await activeActions(db.manager, gateway, 5, ref, {
          strictAnchors: true,
        })
      )[0].anchor_pending,
    ).toBe(true);
  },
);

test.skipIf(!url)(
  'lists open actions by on-chain submission and leaves closed or expired ones out',
  async () => {
    const at = Date.now() - 2 * HOUR;
    await listAction(20, new Date(at + 60_000));
    await listAction(21, new Date(at));
    await listAction(22, new Date(at), { ratified_epoch: 5 });
    await listAction(23, new Date(at), { expiration: 4 });
    await listAction(24, new Date(at), { expired_epoch: 5 });
    const listed = (await activeActions(db.manager, gateway, 5)).map(
      (a) => a.ref,
    );
    expect(listed).toEqual(
      expect.arrayContaining([`${hash(21)}#0`, `${hash(20)}#0`]),
    );
    expect(listed.indexOf(`${hash(21)}#0`)).toBeLessThan(
      listed.indexOf(`${hash(20)}#0`),
    );
    for (const n of [22, 23, 24]) expect(listed).not.toContain(`${hash(n)}#0`);
    const [action] = await activeActions(
      db.manager,
      gateway,
      5,
      `${hash(20)}#0`,
    );
    expect(action).toMatchObject({ id: '20', expiry: 10, grace_open: true });
  },
);

test.skipIf(!url)(
  'a gateway outage fails the read and the pin with 503 and stores no pin',
  async () => {
    await listAction(30, new Date());
    const service = new ActionSurveysService(
      db,
      {
        getLatestBlock: () => Promise.resolve({ slot: 10000, epoch: 5 }),
      } as unknown as ConstructorParameters<typeof ActionSurveysService>[1],
      gateway,
    );
    gatewayDown = true;
    try {
      await expect(service.read(`${hash(30)}#0`)).rejects.toMatchObject({
        status: 503,
      });
      await expect(
        service.pin(
          { action: `${hash(30)}#0`, survey: { txHash: hash(100), index: 0 } },
          'reviewer',
        ),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      gatewayDown = false;
    }
    expect(
      await db.query(
        `SELECT 1 FROM voting_center_survey_pin WHERE proposal_id = '30'`,
      ),
    ).toEqual([]);
  },
);

test.skipIf(!url)(
  'a pin re-reads the action from the gateway, so a window that closed since the check stores nothing',
  async () => {
    await listAction(40, new Date());
    const [action] = await activeActions(
      db.manager,
      gateway,
      5,
      `${hash(40)}#0`,
    );
    const pin = {
      action: action.ref,
      survey: { txHash: hash(100), index: 0 },
    };
    await listAction(40, new Date(Date.now() - 7 * HOUR));
    expect(await savePin(db.manager, gateway, action, pin, 'reviewer')).toBe(
      false,
    );
    await listAction(40, new Date());
    gatewayDown = true;
    try {
      await expect(
        savePin(db.manager, gateway, action, pin, 'reviewer'),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      gatewayDown = false;
    }
    expect(
      await db.query(
        `SELECT 1 FROM voting_center_survey_pin WHERE proposal_id = '40'`,
      ),
    ).toEqual([]);
    expect(await savePin(db.manager, gateway, action, pin, 'reviewer')).toBe(
      true,
    );
  },
);
