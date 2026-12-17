import { beforeEach, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { ClaimMailService } from './claim-mail.service';
import { claimConfirmationText } from './claim-mail-copy';

vi.mock('nodemailer', () => ({ createTransport: vi.fn() }));
const sendMail = vi.fn(() => Promise.resolve({}));
const close = vi.fn();
const settings = {
  CARDANO_NETWORK: 'preview',
  CLAIM_MAIL_ENABLED: 'true',
  CLAIM_MAIL_TEXT_APPROVED: 'v1',
  CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
  CLAIM_MAIL_SMTP_PORT: '2525',
  CLAIM_MAIL_SMTP_USER: 'test-only',
  CLAIM_MAIL_SMTP_PASSWORD: 'test-only',
  CLAIM_MAIL_CONFIRM_URL: 'https://preview.1694.io/entities/claim/confirm',
  CLAIM_MAIL_FROM_ADDRESS: '1694@postmaster.2lovelaces.io',
};
const mail = (patch = {}, paused = false) => {
  const config = new ConfigService({ ...settings, ...patch });
  return new ClaimMailService(config, {
    isEnabled: () => !paused && config.get('CLAIM_MAIL_ENABLED') === 'true',
  });
};
const send = (patch = {}, paused = false) =>
  mail(patch, paused).send(
    'person@example.org',
    'Example',
    'claim-id',
    'a'.repeat(64),
  );
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createTransport).mockReturnValue({ sendMail, close } as never);
});
it('drafts plain entity-specific mail with an ignore instruction and no review promise', () => {
  const text = claimConfirmationText(
    'Example',
    'https://1694.io/confirm#token=abc',
  );
  expect(text).toContain('Example');
  expect(text).toContain('If you did not ask');
  expect(text).not.toMatch(/review within|review takes|verified/i);
});
it.each([
  { CLAIM_MAIL_ENABLED: undefined },
  { CLAIM_MAIL_TEXT_APPROVED: undefined },
  { CLAIM_MAIL_TEXT_APPROVED: 'true' },
  { CARDANO_NETWORK: undefined },
  { CLAIM_MAIL_SMTP_HOST: 'live.smtp.mailtrap.io' },
  { CLAIM_MAIL_SMTP_HOST: 'attacker.example' },
  { CLAIM_MAIL_SMTP_PORT: '25' },
  { CLAIM_MAIL_SMTP_PASSWORD: '' },
  { CLAIM_MAIL_FROM_ADDRESS: 'bad\r\naddress' },
  { CLAIM_MAIL_CONFIRM_URL: 'http://example.org' },
  { CLAIM_MAIL_CONFIRM_URL: 'https://u:p@example.org' },
  { CLAIM_MAIL_CONFIRM_URL: 'https://example.org/?token=oops' },
])(
  'fails closed before SMTP for unsafe or unapproved configuration %j',
  async (patch) => {
    await expect(send(patch)).rejects.toThrow();
    expect(createTransport).not.toHaveBeenCalled();
  },
);
it('uses only STARTTLS with certificate validation, configured sender and a fragment token', async () => {
  await send();
  expect(createTransport).toHaveBeenCalledWith(
    expect.objectContaining({
      requireTLS: true,
      secure: false,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      disableFileAccess: true,
      disableUrlAccess: true,
    }),
  );
  expect(sendMail).toHaveBeenCalledWith(
    expect.objectContaining({
      from: { name: '1694.io', address: settings.CLAIM_MAIL_FROM_ADDRESS },
      to: { address: 'person@example.org', name: '' },
      text: expect.stringContaining('#claimId=claim-id&token='),
    }),
  );
  expect(close).toHaveBeenCalledOnce();
});
it('does not expose SMTP error text or a token in failures', async () => {
  sendMail.mockRejectedValueOnce(new Error('private recipient and password'));
  await expect(send()).rejects.toThrow(
    'The confirmation email could not be sent. Please try again.',
  );
  expect(close).toHaveBeenCalledOnce();
});

it.each([
  ['de', 'Bestätige'],
  ['ja', 'メールアドレス'],
  ['sw', 'Thibitisha'],
  ['vi', 'Xác nhận'],
  ['zh', '确认'],
] as const)(
  'uses approved %s copy and preserves the exact entity name and confirmation link',
  async (locale, subjectText) => {
    const entity = '名称 {link} $&';
    await mail({ CLAIM_MAIL_TEXT_APPROVED: `v1,${locale}:v1` }).send(
      'person@example.org',
      entity,
      'claim-id',
      'abc',
      locale,
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringContaining(subjectText),
        text: expect.stringContaining(entity),
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          'https://preview.1694.io/entities/claim/confirm#claimId=claim-id&token=abc',
        ),
      }),
    );
  },
);

it('uses only approved copy, falling back to English until the requested locale is approved', async () => {
  await mail({ CLAIM_MAIL_TEXT_APPROVED: 'v1,de:v0' }).send(
    'person@example.org',
    'Example',
    'claim-id',
    'abc',
    'de',
  );
  expect(sendMail).toHaveBeenCalledWith(
    expect.objectContaining({
      subject: 'Confirm your email for an entity claim on 1694.io',
    }),
  );
});

it('does not reach SMTP while runtime has paused claim mail', async () => {
  await expect(send({}, true)).rejects.toThrow('not enabled');
  expect(createTransport).not.toHaveBeenCalled();
});
