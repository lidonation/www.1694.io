import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Cip179Surveys1796425200000 } from '../migrations/1796425200000-Cip179Surveys';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { ActionSurveys1796425400000 } from '../migrations/1796425400000-ActionSurveys';
import { activeActions } from './action-survey.store';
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

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`CREATE TABLE proposals (id text PRIMARY KEY, tx_hash text, cert_index integer, created_at timestamptz,
    expiration_epoch integer, enacted_epoch integer, dropped_epoch integer, expired_epoch integer, ratified_epoch integer);
    CREATE TABLE proposal_metadata (proposal_id text PRIMARY KEY, anchor_check text, json_metadata jsonb)`);
  const runner = db.createQueryRunner();
  try {
    await new Cip179Surveys1796425200000().up(runner);
    await new VotingCenterFees1796425300000().up(runner);
    await new ActionSurveys1796425400000().up(runner);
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
    const service = new ActionSurveysService(db, chain);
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
    );
    for (const i of [1, 2, 3, 4])
      await db.query(
        `INSERT INTO proposals (id,tx_hash,cert_index,created_at,expiration_epoch) VALUES ($1,$2,0,now(),10)`,
        [String(i), hash(i)],
      );
    await db.query(
      `INSERT INTO cip179_index_state VALUES (1,1,9999,$1,now())`,
      [hash(901)],
    );
    await db.query(
      `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,end_epoch,submission_mode,valid)
    VALUES ($1,0,100,$2,0,5,5,'{0,3}',10,0,true)`,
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
    await db.query(
      `UPDATE proposals SET created_at=now()-interval '7 hours' WHERE id <> '4'`,
    );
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
  },
);

test.skipIf(!url)(
  'an anchor body that is not an object never holds the action for a linked survey',
  async () => {
    await db.query(
      `INSERT INTO proposals (id,tx_hash,cert_index,created_at,expiration_epoch) VALUES ('9',$1,0,now(),10)`,
      [hash(9)],
    );
    await db.query(
      `INSERT INTO proposal_metadata VALUES ('9','match','{"body":"cip179"}')`,
    );
    const [action] = await activeActions(db.manager, 5, `${hash(9)}#0`);
    expect(action.anchor_pending).toBe(false);
  },
);
