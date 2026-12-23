import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { beforeEach, expect, it, vi } from 'vitest';
import { approvalVersion } from './entity-message-copy';
import {
  EntityMessageDelivery,
  MAX_DELIVERY_ATTEMPTS,
} from './entity-message-delivery';
import { MailRefused, sendEntityMail } from './shared/entity-mail-transport';

vi.mock('./shared/entity-mail-transport', async (load) => ({
  ...(await load<typeof import('./shared/entity-mail-transport')>()),
  sendEntityMail: vi.fn(),
}));
const config = {
  ENTITY_MAIL_ENABLED: 'true',
  ENTITY_MAIL_LAYOUT_APPROVED: 'v1',
  ENTITY_MAIL_TEXT_APPROVED: `ja:claim_approved:${approvalVersion('ja', 'claim_approved')}`,
  CARDANO_NETWORK: 'preview',
  CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
  CLAIM_MAIL_SMTP_PORT: '2525',
  CLAIM_MAIL_SMTP_USER: 'test-only',
  CLAIM_MAIL_SMTP_PASSWORD: 'test-only',
  CLAIM_MAIL_FROM_ADDRESS: 'hello@1694.io',
};
const row = {
  id: 'm1',
  key: 'claim_approved',
  values: { date: '2026-12-06' },
  locale: 'ja',
  email: 'private@example.test',
  attempts: 2,
};
const setup = (overrides = {}) => {
  const settings = { ...config, ...overrides };
  const isEnabled = vi.fn(() => settings.ENTITY_MAIL_ENABLED === 'true');
  const query = vi.fn().mockResolvedValue([]);
  const transaction = vi.fn(
    async (work: (m: { query: typeof query }) => Promise<unknown>) =>
      work({ query }),
  );
  return {
    query,
    transaction,
    isEnabled,
    job: new EntityMessageDelivery(
      {
        transaction,
        query: () => Promise.resolve([{ held: 0 }]),
      } as unknown as DataSource,
      new ConfigService(settings),
      { isEnabled },
    ),
  };
};
beforeEach(() => vi.resetAllMocks());
it.each([
  [{ ENTITY_MAIL_ENABLED: 'false' }, 'switched-off'],
  [{ ENTITY_MAIL_LAYOUT_APPROVED: 'draft' }, 'layout-not-approved'],
  [{ ENTITY_MAIL_TEXT_APPROVED: 'ja:claim_approved:v1' }, 'text-not-approved'],
  [{ CLAIM_MAIL_FROM_ADDRESS: 'relay@example.test' }, 'sender-not-approved'],
  [{ CLAIM_MAIL_FROM_ADDRESS: '' }, 'not-configured'],
  [{ CLAIM_MAIL_SMTP_HOST: 'live.smtp.mailtrap.io' }, 'not-configured'],
])('fails closed without claiming a row for %j', async (overrides, reason) => {
  const { job, transaction } = setup(overrides);
  expect(await job.drain()).toEqual({ skipped: reason });
  expect(transaction).not.toHaveBeenCalled();
  expect(sendEntityMail).not.toHaveBeenCalled();
});
it('locks one eligible row, uses stable identity and sent_at, and never selects unverified disputes', async () => {
  const { job, query } = setup();
  query.mockResolvedValueOnce([row]);
  await job.drain();
  await job.drain();
  expect(query).toHaveBeenNthCalledWith(
    1,
    expect.stringContaining("recipient_kind <> 'dispute'"),
    [['ja:claim_approved']],
  );
  expect(query).toHaveBeenNthCalledWith(
    1,
    expect.stringContaining('FOR UPDATE SKIP LOCKED'),
    [['ja:claim_approved']],
  );
  expect(sendEntityMail).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ from: 'hello@1694.io' }),
    expect.objectContaining({
      to: row.email,
      messageId: '<entity-message-m1@1694.io>',
      text: expect.stringContaining('承認されました'),
    }),
  );
  expect(query).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining('sent_at=clock_timestamp()'),
    ['m1'],
  );
});
it('records only a stable failure code and growing wait, then can deliver after retry', async () => {
  const { job, query } = setup();
  query.mockResolvedValueOnce([row]);
  vi.mocked(sendEntityMail).mockRejectedValueOnce(
    new Error('private@example.test private copy'),
  );
  expect(await job.drain()).toMatchObject({ retrying: 1, unreachable: 1 });
  expect(query).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining('next_attempt_at='),
    ['m1', 'smtp_failed', 120],
  );
  expect(JSON.stringify(query.mock.calls)).not.toContain(row.email);
  query.mockResolvedValueOnce([{ ...row, attempts: 3 }]);
  await job.drain();
  expect(sendEntityMail).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenNthCalledWith(
    5,
    expect.stringContaining('sent_at=clock_timestamp()'),
    ['m1'],
  );
});
it('stops selecting a row once its retries are exhausted', async () => {
  const { job, query } = setup();
  await job.drain();
  expect(query).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining(`attempts < ${MAX_DELIVERY_ATTEMPTS}`),
    [['ja:claim_approved']],
  );
});

it('does not claim while paused, and preserves a row when pause lands during selection', async () => {
  const { job, query, transaction, isEnabled } = setup();
  isEnabled.mockReturnValue(false);
  await job.drain();
  expect(transaction).not.toHaveBeenCalled();

  isEnabled.mockReturnValue(true);
  query.mockImplementationOnce(() => {
    isEnabled.mockReturnValue(false);
    return Promise.resolve([row]);
  });
  await job.drain();
  expect(query).toHaveBeenCalledTimes(1);
  expect(sendEntityMail).not.toHaveBeenCalled();

  isEnabled.mockReturnValue(true);
  query.mockResolvedValueOnce([row]);
  await job.drain();
  await job.drain();
  expect(sendEntityMail).toHaveBeenCalledTimes(1);
});

it.each([
  ['its last attempt', { attempts: MAX_DELIVERY_ATTEMPTS - 1 }, 1],
  ['an address that cannot be written to', { email: 'nowhere' }, 0],
  ['a missing value', { values: {} }, 0],
])('gives up on a message with %s', async (_name, change, sends) => {
  const { job, query } = setup();
  query.mockResolvedValueOnce([{ ...row, ...change }]);
  vi.mocked(sendEntityMail).mockRejectedValue(new MailRefused());
  expect(await job.drain()).toMatchObject({
    sent: 0,
    retrying: 0,
    parked: 1,
    unreachable: 0,
  });
  expect(sendEntityMail).toHaveBeenCalledTimes(sends);
});
