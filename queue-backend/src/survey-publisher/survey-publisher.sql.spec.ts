import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents, Worker } from 'bullmq';
import Redis from 'ioredis';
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
import { VotingCenterFees1796425300000 } from '../../../backend/src/migrations/1796425300000-VotingCenterFees';
import { RoleVoteSigning1796426200000 } from '../../../backend/src/migrations/1796426200000-RoleVoteSigning';
import { SurveyBatchHolds1797200002000 } from '../../../backend/src/migrations/1797200002000-SurveyBatchHolds';
import {
  actionRef,
  type GatewayAction,
} from '../action-surveys/shared/gateway-action-list';
import { presentationHashes } from '../action-surveys/shared/action-survey.store';
import type { GatewaySurvey } from '../action-surveys/shared/gateway-surveys';
import { DEFAULT_ATTEMPTS } from '../queue.constants';
import { Queues } from '../queue.types';
import schedules from '../scheduler/recurring-jobs.json';
import { PresentationCids } from './presentation-cids';
import { SurveyPublisher } from './survey-publisher';

const url =
  process.env.VOTING_FEE_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const TTL = 300;
const CID = 'b'.repeat(59);
const proposal: GatewayAction = {
  id: 'gov_action1x',
  tx_hash: 'b'.repeat(64),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: null,
  return_address: null,
  submitted_epoch: 4,
  submitted_at: '2026-01-01T00:00:00Z',
  expiration: 9,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
};
/** The survey a landed batch leaves on chain for `proposal`. */
const landed = (txHash: string, slot: number) =>
  ({
    tx_hash: txHash,
    survey_index: 0,
    slot,
    spec_version: 5,
    owner: null,
    eligible_roles: [0, 1, 2, 3],
    end_epoch: proposal.expiration,
    submission_mode: 0,
    content_anchor: {
      url: `ipfs://${CID}`,
      hash: presentationHashes(actionRef(proposal))[0],
    },
    linked_actions: [],
    valid: true,
    cancellation: null,
  }) as GatewaySurvey;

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
  let current = true;
  let onChain: GatewaySurvey[] = [];
  const owned = vi.fn<() => Promise<unknown>>();
  let proposals: GatewayAction[] = [];
  const kept = new Map<string, string>();
  const upload = vi.fn<(document: Buffer) => Promise<string>>();
  const submit = vi.fn<(cbor: string) => Promise<string>>();
  const lookup = vi.fn<() => Promise<unknown>>();
  const hashOf = (cbor: string) =>
    C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex();

  /** One queue pod: its own publisher and connections over the shared stores. */
  const publisherOn = (db: DataSource, cids = memoryCids()) =>
    new SurveyPublisher(
      db,
      new ConfigService({
        CARDANO_NETWORK: 'preview',
        VOTING_CENTER_PLATFORM_PAYMENT_KEY: key.to_bech32(),
      }),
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
        readGatewayGovernance: () =>
          Promise.resolve({
            data: proposals,
            epoch: 5,
            updated_at: '2026-01-01T00:00:00Z',
            next_cursor: null,
          }),
      } as never,
      { upload } as never,
      cids,
      {
        owned,
        linked: () => Promise.resolve(new Map()),
        details: () => Promise.resolve(new Map()),
      } as never,
    );
  const memoryCids = () =>
    new PresentationCids({
      get: (key: string) => Promise.resolve(kept.get(key) ?? null),
      set: (key: string, cid: string) =>
        Promise.resolve(kept.set(key, cid) && 'OK'),
      del: (key: string) => Promise.resolve(Number(kept.delete(key))),
    } as never);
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
    current = true;
    onChain = [];
    proposals = [proposal];
    kept.clear();
    owned
      .mockReset()
      .mockImplementation(() =>
        Promise.resolve({ current, slot: readSlot, rows: onChain }),
      );
    upload.mockReset().mockResolvedValue(CID);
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
    void publisherOn(first)
      .publish()
      .catch(() => undefined);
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

  test('reports the transaction and how many surveys it carries', async () => {
    await pastBatch();
    at(1_000);
    proposals = [proposal, { ...proposal, tx_hash: 'c'.repeat(64) }];
    const result = await publisherOn(first).publish();
    expect(result).toEqual({
      txHash: hashOf(submit.mock.calls[0][0]),
      surveys: 2,
    });
  });

  test('a submission that timed out but landed is never published again', async () => {
    await pastBatch();
    at(1_000);
    submit.mockRejectedValueOnce(new Error('outcome unknown'));
    await expect(publisherOn(first).publish()).rejects.toThrow(
      'Survey publication failed: outcome unknown',
    );
    const txHash = hashOf(submit.mock.calls[0][0]);

    // The gateway may show the surveys before or after the batch expires.
    at(1_100);
    await expect(publisherOn(second).publish()).resolves.toEqual({
      skipped: 'batch-in-flight',
    });
    onChain = [landed(txHash, 1_050)];
    at(1_001 + TTL);
    await expect(publisherOn(second).publish()).resolves.toEqual({
      skipped: 'nothing-due',
    });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  test('a batch the network already has is not submitted', async () => {
    await pastBatch();
    at(1_000);
    lookup.mockImplementation(async () => ({
      hash: (await batches(second)).at(-1)?.tx_hash,
    }));
    await expect(publisherOn(first).publish()).resolves.toMatchObject({
      surveys: 1,
    });
    expect(submit).not.toHaveBeenCalled();
  });

  test('nothing due and an ending epoch are successes with a reason', async () => {
    await pastBatch();
    at(1_000);
    proposals = [];
    await expect(publisherOn(first).publish()).resolves.toEqual({
      skipped: 'nothing-due',
    });
    proposals = [proposal];
    // One second before the epoch ends: no slot is left for a batch.
    at(100_000_000 - 1);
    await expect(publisherOn(first).publish()).resolves.toEqual({
      skipped: 'epoch-ending',
    });
    expect(submit).not.toHaveBeenCalled();
  });

  test('a later, stale survey read cannot publish a landed survey again', async () => {
    await pastBatch();
    at(1_000);
    onChain = [landed('d'.repeat(64), 900)];
    owned
      .mockResolvedValueOnce({ current: true, slot: 1_000, rows: onChain })
      .mockResolvedValue({ current: false, slot: 800, rows: [] });
    await expect(publisherOn(first).publish()).resolves.toEqual({
      skipped: 'nothing-due',
    });
    expect(submit).not.toHaveBeenCalled();
  });

  test('a landed survey the gateway does not count is reported, not republished', async () => {
    await pastBatch();
    at(1_000);
    onChain = [{ ...landed('d'.repeat(64), 900), valid: false }];
    await expect(publisherOn(first).publish()).resolves.toEqual({
      skipped: 'nothing-due',
      stuck: 1,
    });
  });

  test.each([
    ['IPFS', () => upload.mockRejectedValueOnce(new Error('IPFS is down'))],
    ['a stale gateway', () => (current = false)],
    [
      'the transaction lookup',
      () => lookup.mockRejectedValueOnce(new HttpException('Busy', 503)),
    ],
    [
      'an unexpected submission result',
      () => submit.mockResolvedValueOnce('0'.repeat(64)),
    ],
  ])('a failure of %s fails the run', async (_, fail) => {
    await pastBatch();
    at(1_000);
    fail();
    await expect(publisherOn(first).publish()).rejects.toThrow(
      /^Survey publication failed: /,
    );
  });

  test('uploads are reused by the other pod until their batch is accepted', async () => {
    await pastBatch();
    at(1_000);
    submit.mockRejectedValueOnce(new Error('provider down'));
    await expect(publisherOn(first).publish()).rejects.toThrow();
    at(1_001 + TTL);
    await publisherOn(second).publish();
    expect(submit).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(kept.size).toBe(0);
  });

  describe.skipIf(!process.env.QUOTA_TEST_REDIS_HOST)('on real queues', () => {
    const connection = {
      host: process.env.QUOTA_TEST_REDIS_HOST,
      port: Number(process.env.QUOTA_TEST_REDIS_PORT ?? 6379),
    };
    const job = schedules.find(
      ({ queue }) => queue === String(Queues.SURVEY_PUBLISHER),
    );
    let queue: Queue;
    let events: QueueEvents;
    let workers: Worker[];
    let redis: Redis[];

    beforeEach(async () => {
      const options = { connection, prefix: `test-${randomUUID()}` };
      queue = new Queue(Queues.SURVEY_PUBLISHER, {
        ...options,
        defaultJobOptions: { attempts: DEFAULT_ATTEMPTS },
      });
      events = new QueueEvents(Queues.SURVEY_PUBLISHER, options);
      await events.waitUntilReady();
      redis = [new Redis(connection), new Redis(connection)];
      await forgetUpload();
      workers = [first, second].map((db, pod) => {
        const publisher = publisherOn(db, new PresentationCids(redis[pod]));
        return new Worker(
          Queues.SURVEY_PUBLISHER,
          () => publisher.publish(),
          options,
        );
      });
    });
    afterEach(async () => {
      await Promise.all(workers.map((worker) => worker.close()));
      await events.close();
      await queue.obliterate({ force: true });
      await queue.close();
      await forgetUpload();
      for (const client of redis) client.disconnect();
    });
    /** The document hash is the same in every run of this suite. */
    const forgetUpload = () =>
      new PresentationCids(redis[0]).forget(
        presentationHashes(actionRef(proposal)),
      );
    const trigger = () => queue.add(job.name, {}, job.opts);

    test('two workers triggered at once submit exactly one transaction', async () => {
      await pastBatch();
      at(1_000);
      // Hold both runs open until each has read the chain, so they overlap.
      let uploads = 0;
      let release: () => void;
      const both = new Promise<void>((resolve) => (release = resolve));
      upload.mockImplementation(async () => {
        if (++uploads === 2) release();
        await both;
        return CID;
      });
      const jobs = await Promise.all([trigger(), trigger()]);
      const results = await Promise.all(
        jobs.map((added) => added.waitUntilFinished(events, 10_000)),
      );
      expect(uploads).toBe(2);
      expect(submit).toHaveBeenCalledTimes(1);
      expect(results).toEqual(
        expect.arrayContaining([
          { txHash: hashOf(submit.mock.calls[0][0]), surveys: 1 },
          { skipped: 'batch-in-flight' },
        ]),
      );
    });

    test('a provider error fails the job at once, without a second submission', async () => {
      await pastBatch();
      at(1_000);
      submit.mockRejectedValue(new Error('provider down'));
      const failed = await trigger();
      await expect(failed.waitUntilFinished(events, 10_000)).rejects.toThrow(
        'Survey publication failed: provider down',
      );
      expect(await failed.getState()).toBe('failed');
      const next = await trigger();
      await expect(next.waitUntilFinished(events, 10_000)).resolves.toEqual({
        skipped: 'batch-in-flight',
      });
      expect(submit).toHaveBeenCalledTimes(1);
    });
  });
});
