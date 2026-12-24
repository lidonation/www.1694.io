import type { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  MailRefused,
  sendEntityMail,
  smtpSettings,
} from '../../mail/shared/entity-mail-transport';
import type { MessageLocale } from './message-locale';
import { fixedNoticeText } from './notice-content';
import { httpsOrigin, siteOrigin } from './site-origin';

export type EmailConfig = {
  smtp: NonNullable<ReturnType<typeof smtpSettings>>;
  /** Signs unsubscribe links and hashes addresses. */
  secret: string;
  site: string;
  /** Mailbox providers post one-click unsubscribes here; the site itself takes no POST. */
  api: string;
};

/** Every email setting, or nothing: a partial configuration leaves email off. */
export function emailConfig(config: ConfigService): EmailConfig | null {
  const secret = config.get<string>('NOTIFICATION_EMAIL_SECRET');
  const site = siteOrigin(config);
  const api = httpsOrigin(config.get<string>('NOTIFICATION_API_ORIGIN'));
  const smtp = smtpSettings(config);
  if (!secret || secret.length < 32 || !site || !api || !smtp) return null;
  return { smtp, secret, site, api };
}

/** One spelling per mailbox, so limits, blocks and bounce reports match it. */
export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());

const sign = (secret: string, text: string) =>
  createHmac('sha256', secret).update(text).digest('hex');

export const emailHash = (secret: string, address: string) =>
  sign(secret, `address:${address}`);

/**
 * Names one person's use of one address. The same each time they connect it, so the link in
 * an old message still works after they come back.
 */
export function unsubscribeIdOf(
  secret: string,
  recipient: string,
  address: string,
) {
  const hex = sign(secret, `link:${recipient}:${address}`);
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
}

/** Proves that 1694 put this unsubscribe ID in a message; it can only switch email off. */
export const unsubscribeToken = (secret: string, id: string) =>
  `${id}.${sign(secret, `unsubscribe:${id}`)}`;

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const tokenShape = new RegExp(`^(${uuid})\\.[0-9a-f]{64}$`);

/** The unsubscribe ID in a token 1694 signed, or null. */
export function unsubscribeIdIn(secret: string, token: string): string | null {
  const id = tokenShape.exec(token)?.[1];
  if (!id) return null;
  const expected = Buffer.from(unsubscribeToken(secret, id));
  return timingSafeEqual(Buffer.from(token), expected) ? id : null;
}

/**
 * The page a link in a message opens. The token is in the fragment, which stays out of
 * access logs and referrers, and nothing happens until the person presses the button there.
 */
export function emailPageUrl(
  { site }: Pick<EmailConfig, 'site'>,
  locale: MessageLocale,
  action: 'confirm' | 'stop',
  token: string,
) {
  const url = new URL(`/${locale}/notifications/email`, site);
  url.hash = new URLSearchParams({ action, token }).toString();
  return url.href;
}

/**
 * Sends one message with its way out: a link in the text and the RFC 8058 one-click header.
 * True when the mail server accepted it, false when it refused it; rejects when the server
 * could not be reached.
 */
export async function sendEmail(
  config: EmailConfig,
  mail: {
    to: string;
    subject: string;
    text: string;
    locale: MessageLocale;
    unsubscribeId: string;
    /** The same for every attempt, so a mailbox can drop a repeat. */
    messageId?: string;
  },
): Promise<boolean> {
  const { to, subject, text, locale, unsubscribeId, messageId } = mail;
  const token = unsubscribeToken(config.secret, unsubscribeId);
  const footer = fixedNoticeText('emailFooter', locale, {
    settings: new URL(`/${locale}/notifications/settings`, config.site).href,
    stop: emailPageUrl(config, locale, 'stop', token),
  });
  try {
    await sendEntityMail(config.smtp, {
      to,
      subject,
      text: `${text}\n\n-- \n${footer}\n`,
      messageId,
      headers: {
        'List-Unsubscribe': `<${config.api}/notification-email/unsubscribe/${token}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        'Auto-Submitted': 'auto-generated',
      },
    });
    return true;
  } catch (error) {
    if (error instanceof MailRefused) return false;
    throw error;
  }
}

/** A chat message as an email: its first paragraph is the title. */
export function emailParts(message: string) {
  const end = message.indexOf('\n\n');
  return end < 0
    ? { subject: message, text: message }
    : { subject: message.slice(0, end), text: message.slice(end + 2) };
}
