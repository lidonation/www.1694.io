import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  decryptPush,
  pushBrowser,
} from '../../../backend/src/notifications/push-browser.fixture';
import { chatTestDatabase } from '../../test/chat-database';
import { PushWorker } from './chat.workers';
import { CHAT_MAX_ATTEMPTS } from './shared/notification-lock';
import { PushLinks } from './shared/push-links';
import { deviceId, pushConfig } from './shared/web-push';

const { url, db, create, drop } = chatTestDatabase();
const settings = {
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_VAPID_PRIVATE_KEY: Buffer.alloc(32, 7).toString('base64url'),
};
const config = (values: object = settings) => new ConfigService({ ...values });
const push = pushConfig(config());
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const worker = (values?: object, source: DataSource = db) =>
  new PushWorker(source, config(values), runtimeConfig);
const message = JSON.stringify({ title: 'A title', body: 'Private text' });

/** A push service whose answer may depend on the browser it is asked to reach. */
function pushService(answer: (endpoint: string) => number | Error = () => 201) {
  const sends: { endpoint: string; body: Buffer }[] = [];
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const endpoint = String(input);
    sends.push({ endpoint, body: Buffer.from(init.body as Uint8Array) });
    const result = answer(endpoint);
    if (result instanceof Error) throw result;
    return new Response(null, {
      status: result,
      headers: result === 429 ? { 'retry-after': '30' } : {},
    });
  });
  return sends;
}

async function owe(recipient = 'delegator:stake1', browser = pushBrowser()) {
  const id = deviceId(browser.subscription.endpoint);
  await new PushLinks(db).add(push, recipient, browser.subscription);
  await db.query(
    `INSERT INTO notification_push_job (recipient, subscription_id, message, notice_key, event)
    VALUES ($1, $2, $3, 'notice', 'new-action')`,
    [recipient, id, message],
  );
  return { ...browser, id, endpoint: browser.subscription.endpoint };
}
type Job = { subscription_id: string; attempts: number; sent_at: Date | null };
const jobs = (): Promise<Job[]> =>
  db.query('SELECT * FROM notification_push_job ORDER BY id');
const devices = async () => {
  const rows: { subscription_id: string }[] = await db.query(
    'SELECT subscription_id FROM notification_push_link ORDER BY created_at',
  );
  return rows.map((row) => row.subscription_id);
};

beforeAll(create);
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  for (const level of ['warn', 'error'] as const)
    vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification_push_link, notification_push_job, notification_chat_pause',
    );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(drop);

describe.skipIf(!url)('Push worker (real PostgreSQL)', () => {
  it('sends each connected browser its message, encrypted for it', async () => {
    const browsers = [await owe(), await owe()];
    const sends = pushService();
    expect(await worker().process()).toMatchObject({ sent: 2, retrying: 0 });
    for (const browser of browsers) {
      const sent = sends.find(({ endpoint }) => endpoint === browser.endpoint);
      expect(decryptPush(browser, sent.body)).toBe(message);
    }
    expect(await worker().process()).toEqual({ skipped: 'nothing-due' });
    expect(sends).toHaveLength(2);
  });

  it('tells a browser shared by two roles once', async () => {
    const browser = await owe();
    await owe('drep:stake1', browser);
    const sends = pushService();
    await worker().process();
    await worker().process();
    expect(sends).toHaveLength(1);
  });

  it.each([404, 410])(
    'removes a browser whose push service answers %i, and only that one',
    async (status) => {
      const gone = await owe();
      const live = await owe();
      pushService((endpoint) => (endpoint === gone.endpoint ? status : 201));
      expect(await worker().process()).toMatchObject({
        sent: 1,
        retrying: 0,
        parked: 0,
      });
      expect(await devices()).toEqual([live.id]);
      expect((await jobs()).map((job) => job.subscription_id)).toEqual([
        live.id,
      ]);
    },
  );

  it('removes browsers connected under a replaced key without sending', async () => {
    await owe();
    const sends = pushService();
    await worker({
      ...settings,
      NOTIFICATION_VAPID_PRIVATE_KEY: Buffer.alloc(32, 8).toString('base64url'),
    }).process();
    expect(sends).toEqual([]);
    expect(await devices()).toEqual([]);
    expect(await jobs()).toEqual([]);
  });

  it('retries a refusal later and parks it after the last attempt', async () => {
    await owe();
    pushService(() => 400);
    expect(await worker().process()).toMatchObject({ retrying: 1 });
    expect(await worker().process()).toEqual({ skipped: 'nothing-due' });
    await db.query(
      'UPDATE notification_push_job SET attempts = $1, next_attempt_at = now()',
      [CHAT_MAX_ATTEMPTS - 1],
    );
    await expect(worker().process()).rejects.toThrow('1 used the last attempt');
    expect(await devices()).toHaveLength(1);
    expect(await new PushLinks(db).retry('delegator:stake1')).toEqual({
      retried: 1,
    });
    pushService();
    expect(await worker().process()).toMatchObject({ sent: 1 });
  });

  it('pauses for the delay a push service asks for', async () => {
    await owe();
    pushService(() => 429);
    expect(await worker().process()).toMatchObject({ reason: 'rate-limited' });
    expect(await worker().process()).toEqual({ skipped: 'rate-limited' });
    expect((await jobs())[0].attempts).toBe(0);
  });

  it('fails without naming the browser, its keys or the text', async () => {
    const browser = await owe();
    pushService(() => new Error(`connect ${browser.endpoint}`));
    const error: Error = await worker()
      .process()
      .then(
        () => new Error('The job did not fail'),
        (cause: Error) => cause,
      );
    expect(error.message).toContain('1 could not reach the provider');
    const logged = vi.mocked(Logger.prototype.warn).mock.calls.join();
    for (const secret of [
      browser.endpoint,
      browser.subscription.keys.auth,
      settings.NOTIFICATION_VAPID_PRIVATE_KEY,
      'Private text',
    ])
      expect(`${error.message}${error.stack}${logged}`).not.toContain(secret);
  });

  it('sends nothing without a key or while switched off', async () => {
    await owe();
    const sends = pushService();
    expect(await worker({}).process()).toEqual({ skipped: 'not-configured' });
    runtimeConfig.isEnabled.mockReturnValue(false);
    expect(await worker().process()).toEqual({ skipped: 'switched-off' });
    expect(sends).toEqual([]);
  });
});
