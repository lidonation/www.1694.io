import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vitest';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { RoleVoteSigning1796426200000 } from '../migrations/1796426200000-RoleVoteSigning';
import { SurveyBatchHolds1797200002000 } from '../migrations/1797200002000-SurveyBatchHolds';
import { SurveyPublisher } from './survey-publisher';

const url =
  process.env.VOTING_FEE_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const TTL = 300;

describe.skipIf(!url)('survey batches across processes', () => {
  const schema = `test_survey_batch_${randomUUID().replaceAll('-', '')}`;
  const connect = () =>
    new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
  // One connection pool per process: nothing else is shared between publishers.
  let first: DataSource;
  let second: DataSource;

  const key = C.PrivateKey.generate_ed25519();
  const address = C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(key.to_public().hash()),
  )
    .to_address()
    .to_bech32();
  const input = `${'1'.repeat(64)}#0`;
  let slot = 0;
  let readSlot = 0;
  const submit = vi.fn<(cbor: string) => Promise<string>>();
  const lookup = vi.fn<() => Promise<unknown>>();
  const hashOf = (cbor: string) =>
    C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex();

  const publisherOn = (db: DataSource) =>
    new SurveyPublisher(
      db,
      new ConfigService({
        VOTING_CENTER_SURVEY_PUBLISH_ENABLED: 'true',
        VOTING_CENTER_PLATFORM_PAYMENT_KEY: key.to_bech32(),
      }),
      { configuredNetworkId: () => 0 } as never,
      {
        getLatestBlock: () =>
          Promise.resolve({ epoch: 5, slot, time: 1_800_000_000 + slot }),
        getEpoch: () => Promise.resolve({ end_time: 1_900_000_000 }),
        getEpochParameters: () =>
          Promise.resolve({
            min_fee_a: 44,
            min_fee_b: 155381,
            key_deposit: '2000000',
            pool_deposit: '500000000',
            coins_per_utxo_size: '4310',
            max_val_size: 5000,
            max_tx_size: 16384,
          }),
        getAddressUtxos: () =>
          // Two spendable inputs, so a held one alone does not stop a second batch.
          Promise.resolve(
            ['1', '2'].map((id) => ({
              address,
              tx_hash: id.repeat(64),
              output_index: 0,
              amount: [{ unit: 'lovelace', quantity: '5000000' }],
            })),
          ),
        getTransaction: lookup,
        submitTransaction: submit,
      } as never,
      {
        uploadAttachmentToIPFS: () =>
          Promise.resolve({ ipfs_hash: 'b'.repeat(59) }),
      } as never,
      {
        open: () =>
          Promise.resolve([
            {
              id: 'gov_action1x',
              ref: `${'b'.repeat(64)}#0`,
              expiry: 9,
              grace_open: false,
              anchor_pending: false,
              linked: null,
              platform: null,
              extension: null,
              published: false,
              extension_published: false,
            },
          ]),
      } as never,
      {
        owned: () => Promise.resolve({ current: true, slot: readSlot }),
      } as never,
    );
  const at = (tip: number, read = tip) => {
    slot = tip;
    readSlot = read;
  };
  const batches = (db: DataSource) =>
    db.query<{ tx_hash: string; expires_slot: string; fee_inputs: string[] }[]>(
      `SELECT tx_hash, expires_slot, fee_inputs FROM voting_center_fee_transaction
        WHERE role = 'survey_batch' ORDER BY expires_slot`,
    );
  /** A batch that has already expired, so publishers need no start-up wait. */
  const pastBatch = () =>
    first.query(
      `INSERT INTO voting_center_fee_transaction
        (tx_hash, role, credential, mode, state, unsigned_tx, expires_slot, wallet_signers, fee_inputs)
       VALUES ('past', 'survey_batch', 'platform', 'sponsored', 'pending', '', 10, '{}', '{}')`,
    );

  beforeAll(async () => {
    first = await connect();
    second = await connect();
    await first.query(`CREATE SCHEMA ${schema}`);
    const runner = first.createQueryRunner();
    await new VotingCenterFees1796425300000().up(runner);
    await new RoleVoteSigning1796426200000().up(runner);
    await new SurveyBatchHolds1797200002000().up(runner);
    await runner.release();
  });
  beforeEach(async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    await first.query('DELETE FROM voting_center_fee_transaction');
    lookup.mockReset().mockRejectedValue(new HttpException('Not found', 404));
    submit
      .mockReset()
      .mockImplementation((cbor) => Promise.resolve(hashOf(cbor)));
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await first?.query(`DROP SCHEMA ${schema} CASCADE`);
    await first?.destroy();
    await second?.destroy();
  });

  test('a batch is recorded before it is sent and blocks every process until it expires', async () => {
    await pastBatch();
    at(1_000);
    let seenAtSubmission: unknown;
    submit.mockImplementationOnce(async (cbor) => {
      seenAtSubmission = (await batches(second)).at(-1);
      return hashOf(cbor);
    });
    await publisherOn(first).publish();
    expect(seenAtSubmission).toEqual({
      tx_hash: hashOf(submit.mock.calls[0][0]),
      expires_slot: String(1_000 + TTL),
      fee_inputs: [input],
    });

    const other = publisherOn(second);
    at(1_000 + TTL, 2_000);
    await other.publish();
    at(2_000, 1_000 + TTL);
    await other.publish();
    expect(submit).toHaveBeenCalledTimes(1);

    at(1_001 + TTL);
    await other.publish();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  test('two processes publishing at once send one batch', async () => {
    await pastBatch();
    at(1_000);
    await Promise.all([
      publisherOn(first).publish(),
      publisherOn(second).publish(),
    ]);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await batches(first)).toHaveLength(2);
  });

  test.each([
    [
      'a crash before submission',
      () => lookup.mockImplementationOnce(() => new Promise(() => {})),
      0,
    ],
    [
      'a failed submission',
      () => submit.mockRejectedValueOnce(new Error('timed out')),
      1,
    ],
  ])('%s keeps the hold until it expires', async (_, interrupt, sent) => {
    await pastBatch();
    at(1_000);
    interrupt();
    void publisherOn(first).publish();
    await vi.waitFor(async () => {
      expect(await batches(second)).toHaveLength(2);
      expect(lookup).toHaveBeenCalledTimes(1);
      expect(submit).toHaveBeenCalledTimes(sent);
    });

    const restarted = publisherOn(second);
    at(1_000 + TTL);
    await restarted.publish();
    expect(submit).toHaveBeenCalledTimes(sent);
    at(1_001 + TTL);
    await restarted.publish();
    expect(submit).toHaveBeenCalledTimes(sent + 1);
  });

  test('without any stored batch, a new process first waits one batch lifetime', async () => {
    const publisher = publisherOn(first);
    at(1_000);
    await publisher.publish();
    at(1_000 + TTL);
    await publisher.publish();
    expect(submit).not.toHaveBeenCalled();
    at(1_001 + TTL);
    await publisher.publish();
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
