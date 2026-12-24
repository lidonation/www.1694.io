import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { rememberNotificationLocale } from './notification-locale';
import {
  emailAddress,
  type EmailConfig,
  emailConfig,
  emailPageUrl,
  sendEmail,
  unsubscribeIdIn,
} from './shared/email';
import {
  EMAIL_CONFIRM_SECONDS,
  type EmailDisabled,
  EmailLinks,
} from './shared/email-links';
import type { MessageLocale } from './shared/message-locale';
import { fixedNoticeText } from './shared/notice-content';
import { notificationLocale } from './shared/recipient-locale';
import { noticeRecipient } from './voting-center-notice.contract';
import { sameSecret } from './same-secret';

const digest = (text: string) =>
  createHash('sha256').update(text).digest('hex');

// Mailtrap's names. A soft bounce is temporary, and Mailtrap tries it again itself.
const DISABLING = new Map<string, EmailDisabled>([
  ['bounce', 'bounced'],
  ['spam', 'complained'],
  // Mailtrap then drops all our mail to the address, so it no longer works for us either.
  ['unsubscribe', 'complained'],
]);
const mailEvents = z.object({
  events: z.array(z.object({ event: z.string(), email: z.string() })),
});

/** What email needs beyond the other channels: confirming an address, and ways to stop. */
export class EmailChannel {
  readonly links: EmailLinks;

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly enabled: () => boolean,
  ) {
    this.links = new EmailLinks(db, () => this.secret());
  }

  private secret() {
    return this.config.get<string>('NOTIFICATION_EMAIL_SECRET');
  }

  private webhookSecret() {
    const secret = this.config.get<string>('NOTIFICATION_EMAIL_WEBHOOK_SECRET');
    return secret && secret.length >= 32 ? secret : null;
  }

  // Without the webhook secret nobody would hear of bounces, so no address may be connected.
  private settings(): EmailConfig | null {
    return this.enabled() && this.webhookSecret()
      ? emailConfig(this.config)
      : null;
  }

  require(): EmailConfig {
    const settings = this.settings();
    if (!settings)
      throw new ServiceUnavailableException('Email is not configured');
    return settings;
  }

  async status(owner: GovernanceIdentity) {
    return {
      enabled: Boolean(this.settings()),
      ...(await this.links.status(noticeRecipient(owner))),
    };
  }

  /** Mails a single-use confirmation link; only its hash is stored. */
  async beginLink(
    owner: GovernanceIdentity,
    locale: MessageLocale | undefined,
    input: string | undefined,
  ) {
    const settings = this.require();
    const address = emailAddress.safeParse(input);
    if (!address.success)
      throw new BadRequestException('Invalid email address');
    const recipient = noticeRecipient(owner);
    const token = randomBytes(32).toString('hex');
    const tokenHash = digest(token);
    const pending = await this.links.beginAddress(
      recipient,
      address.data,
      tokenHash,
    );
    if (pending === 'blocked') throw this.refused();
    if (pending === 'limited')
      throw new HttpException('Wait before asking for another link', 429);
    await rememberNotificationLocale(this.db, owner, locale);
    const language = (await notificationLocale(this.db, recipient)) ?? 'en';
    let accepted: boolean;
    try {
      accepted = await sendEmail(settings, {
        to: address.data,
        subject: fixedNoticeText('emailConfirmSubject', language),
        text: fixedNoticeText('emailConfirm', language, {
          url: emailPageUrl(settings, language, 'confirm', token),
        }),
        locale: language,
        unsubscribeId: pending.unsubscribeId,
      });
    } catch {
      await this.links.abandon(recipient, tokenHash);
      throw new BadGatewayException('The confirmation could not be sent');
    }
    if (!accepted) {
      await this.links.abandon(recipient, tokenHash);
      throw this.refused();
    }
    return {
      address: address.data,
      expiresInSeconds: EMAIL_CONFIRM_SECONDS,
    };
  }

  private refused() {
    return new UnprocessableEntityException('This address cannot be used');
  }

  /** Sends the live test; false when the address was disconnected meanwhile. */
  async sendTest(owner: GovernanceIdentity, to: string, text: string) {
    const recipient = noticeRecipient(owner);
    const unsubscribeId = await this.links.unsubscribeId(recipient);
    if (!unsubscribeId) return false;
    const locale = (await notificationLocale(this.db, recipient)) ?? 'en';
    return sendEmail(this.require(), {
      to,
      subject: fixedNoticeText('emailTestSubject', locale),
      text,
      locale,
      unsubscribeId,
    });
  }

  /** Works without a session: the link may be opened on another device. */
  async confirm(token: string) {
    this.require();
    return { confirmed: await this.links.confirm(digest(token)) };
  }

  /** Works while notifications are switched off, and again for a link already used. */
  async unsubscribe(token: string) {
    const secret = this.secret();
    const id = secret ? unsubscribeIdIn(secret, token) : null;
    if (!id) return { unsubscribed: false };
    await this.links.unsubscribe(id);
    return { unsubscribed: true };
  }

  async setDaily(owner: GovernanceIdentity, daily: boolean) {
    this.require();
    return this.links.setDaily(noticeRecipient(owner), daily);
  }

  /** Bounces and complaints, signed by Mailtrap over the exact bytes it sent. */
  async mailEvents(signature: string | undefined, body: unknown) {
    const secret = this.webhookSecret();
    if (
      !secret ||
      !Buffer.isBuffer(body) ||
      !sameSecret(
        signature,
        createHmac('sha256', secret).update(body).digest('hex'),
      )
    )
      throw new UnauthorizedException();
    let input: unknown;
    try {
      input = JSON.parse(body.toString('utf8'));
    } catch {
      throw new BadRequestException('Invalid mail events');
    }
    const parsed = mailEvents.safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid mail events');
    for (const { event, email } of parsed.data.events) {
      const reason = DISABLING.get(event);
      const address = emailAddress.safeParse(email);
      if (reason && address.success)
        await this.links.disable(address.data, reason);
    }
  }
}
