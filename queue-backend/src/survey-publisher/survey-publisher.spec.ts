import { PrivateKey } from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { of, throwError } from 'rxjs';
import { expect, test, vi } from 'vitest';
import type { Action } from '../action-surveys/shared/action-survey.store';
import { batchTtl } from '../action-surveys/shared/definition-transaction';
import { Queues } from '../queue.types';
import schedules from '../scheduler/recurring-jobs.json';
import { PresentationCids } from './presentation-cids';
import { PresentationUploader } from './presentation-uploader';
import { dueDefinitions, SurveyPublisher } from './survey-publisher';

test('a definition batch cannot stay valid into the next epoch', () => {
  const tip = { slot: 10_000, time: 1_800_000_000 };
  expect(batchTtl(tip, tip.time + 86_400)).toBe(10_300);
  expect(batchTtl(tip, tip.time + 100)).toBe(10_099);
  expect(batchTtl(tip, tip.time + 1)).toBeNull();
});

const candidate = (roles: number[]) => ({
  txHash: 'a'.repeat(64),
  index: 0,
  roles,
  question: 0,
  options: { yes: 0, no: 1, abstain: 2 },
});
const action = (over: Partial<Action> = {}): Action => ({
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
  ...over,
});

test('owes a definition only to actions without one on chain', () => {
  expect(dueDefinitions([action()]).due).toEqual([
    { action: action(), extension: false },
  ]);
  expect(
    dueDefinitions([
      action({ published: true, platform: candidate([0, 1, 2, 3]) }),
    ]).due,
  ).toEqual([]);
});

test('a landed definition the gateway does not count is stuck, never republished', () => {
  expect(dueDefinitions([action({ published: true })])).toEqual({
    due: [],
    stuck: 1,
  });
});

test('an older DRep/Stakeholder-only definition is extended for SPO and CC', () => {
  const old = action({ published: true, platform: candidate([0, 3]) });
  expect(dueDefinitions([old]).due).toEqual([{ action: old, extension: true }]);
});

test('runs every 5 minutes and is never retried by BullMQ', () => {
  expect(
    schedules.find(({ queue }) => queue === String(Queues.SURVEY_PUBLISHER)),
  ).toMatchObject({ pattern: '*/5 * * * *', opts: { attempts: 1 } });
});

test.each([undefined, ''])(
  'a platform wallet key of %j is a success that touches nothing',
  async (VOTING_CENTER_PLATFORM_PAYMENT_KEY) => {
    const untouched = new Proxy(
      {},
      {
        get: () => {
          throw new Error('must not be used');
        },
      },
    ) as never;
    const publisher = new SurveyPublisher(
      untouched,
      new ConfigService({
        CARDANO_NETWORK: 'preview',
        VOTING_CENTER_PLATFORM_PAYMENT_KEY,
      }),
      untouched,
      untouched,
      untouched,
      untouched,
    );
    await expect(publisher.publish()).resolves.toEqual({
      skipped: 'no-wallet',
    });
  },
);

test.each([
  ['key', { VOTING_CENTER_PLATFORM_PAYMENT_KEY: 'not-a-key' }],
  [
    'network',
    {
      CARDANO_NETWORK: 'preprod',
      VOTING_CENTER_PLATFORM_PAYMENT_KEY:
        PrivateKey.generate_ed25519().to_bech32(),
    },
  ],
])('an invalid wallet %s fails the run and says so', async (_, settings) => {
  const publisher = new SurveyPublisher(
    null,
    new ConfigService({ CARDANO_NETWORK: 'preview', ...settings }),
    null,
    null,
    null,
    null,
  );
  await expect(publisher.publish()).rejects.toThrow(
    'Survey publication failed: VOTING_CENTER_PLATFORM_PAYMENT_KEY or CARDANO_NETWORK is not valid',
  );
});

const cluster = new ConfigService({
  IPFS_CLUSTER_API_URL: 'http://cluster:9094',
  IPFS_CLUSTER_API_USER: 'publisher',
  IPFS_CLUSTER_API_PASSWORD: 'cluster-secret',
});
const CID = 'b'.repeat(59);

test('uploads the exact document bytes to the cluster', async () => {
  const post = vi.fn((_url: string, _form: FormData) =>
    of({ data: [{ cid: CID, name: 'attachment', size: 3 }] }),
  );
  const uploader = new PresentationUploader(cluster, {
    post,
  } as unknown as HttpService);
  await expect(uploader.upload(Buffer.from('doc'))).resolves.toBe(CID);
  const [url, form] = post.mock.calls[0];
  expect(url).toMatch(/^http:\/\/cluster:9094\/add\?/);
  expect(await (form.get('file') as Blob).text()).toBe('doc');
});

test('a failed upload never names the cluster credentials', async () => {
  const uploader = new PresentationUploader(cluster, {
    post: () =>
      throwError(() =>
        Object.assign(new Error('Request failed'), {
          response: { status: 500 },
          config: { auth: { password: 'cluster-secret' } },
        }),
      ),
  } as unknown as HttpService);
  const error = await uploader
    .upload(Buffer.from('doc'))
    .catch((e: Error) => e);
  expect(error).toMatchObject({ message: 'IPFS upload failed: status 500' });
  expect(error).not.toHaveProperty('cause');
});

test('refuses to run without an IPFS cluster, or with a CID it cannot anchor', async () => {
  await expect(
    new PresentationUploader(new ConfigService({}), null).upload(
      Buffer.from('doc'),
    ),
  ).rejects.toThrow('IPFS cluster is not configured');
  const http = {
    post: () => of({ data: [{ cid: 'bad/cid', name: 'attachment' }] }),
  } as unknown as HttpService;
  await expect(
    new PresentationUploader(cluster, http).upload(Buffer.from('doc')),
  ).rejects.toThrow('Invalid presentation CID');
});

test('kept CIDs expire, and failing to clear them does not fail a sent batch', async () => {
  const set = vi.fn().mockResolvedValue('OK');
  const del = vi.fn().mockRejectedValue(new Error('Redis is away'));
  const cids = new PresentationCids({ set, del } as unknown as Redis);
  await cids.keep('hash', CID);
  expect(set).toHaveBeenCalledWith(
    'survey-presentation-cid:hash',
    CID,
    'EX',
    604_800,
  );
  await expect(cids.forget(['hash'])).resolves.toBeUndefined();
  expect(del).toHaveBeenCalledWith('survey-presentation-cid:hash');
});
