import {
  BadGatewayException,
  ConflictException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { rememberNotificationLocale } from './notification-locale';
import type { MessageLocale } from './shared/message-locale';
import { fixedNoticeText } from './shared/notice-content';
import { PushLinks } from './shared/push-links';
import { pushPayload } from './shared/push-payload';
import { isRateLimited } from './shared/rate-limited';
import { notificationLocale } from './shared/recipient-locale';
import {
  type PushConfig,
  pushConfig,
  type PushSubscription,
  sendPush,
} from './shared/web-push';
import { noticeRecipient } from './voting-center-notice.contract';

/** Runs `send` unless `key` ran one within the test cooldown. */
type Throttle = <T>(key: string, send: () => Promise<T>) => Promise<T>;

/** Notices in the browsers a person connected (#769). */
export class PushChannel {
  private readonly links: PushLinks;

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly enabled: () => boolean,
    private readonly throttle: Throttle,
  ) {
    this.links = new PushLinks(db);
  }

  async status(owner: GovernanceIdentity) {
    const recipient = noticeRecipient(owner);
    const push = this.enabled() ? pushConfig(this.config) : null;
    return {
      enabled: Boolean(push),
      ...(await this.links.status(recipient)),
      publicKey: push?.publicKey ?? null,
      devices: await this.links.devices(recipient),
    };
  }

  async retry(owner: GovernanceIdentity) {
    this.require();
    return this.links.retry(noticeRecipient(owner));
  }

  /** Disconnects every browser. */
  unlink(owner: GovernanceIdentity) {
    return this.links.unlink(noticeRecipient(owner));
  }

  /** Stores a browser only after its push service accepted a real message for it. */
  async connect(
    owner: GovernanceIdentity,
    subscription: PushSubscription,
    locale?: MessageLocale,
  ) {
    const push = this.require();
    const recipient = noticeRecipient(owner);
    const payload = await this.greeting(recipient, locale);
    const accepted = await this.throttle(`push-connect:${recipient}`, () =>
      // Never log the failure: it may name the push address.
      sendPush(push, subscription, payload).catch(() => null),
    );
    if (accepted === null || (accepted !== 'gone' && isRateLimited(accepted)))
      throw new BadGatewayException('The push service could not be reached');
    if (accepted !== true)
      throw new UnprocessableEntityException(
        'The push service refused this browser',
      );
    await this.links.add(push, recipient, subscription);
    // Reconnecting is one of the two ways the card offers to clear a failure.
    await this.links.retry(recipient);
    await rememberNotificationLocale(this.db, owner, locale);
    return { connected: true };
  }

  async test(owner: GovernanceIdentity, device: string) {
    const push = this.require();
    const recipient = noticeRecipient(owner);
    if (!(await this.links.devices(recipient)).includes(device))
      throw new ConflictException('This browser is not connected');
    const payload = await this.greeting(recipient);
    const accepted = await this.throttle(`push:${recipient}:${device}`, () =>
      this.links.send(push, device, payload).catch(() => false),
    );
    return { delivered: accepted === true };
  }

  disconnect(owner: GovernanceIdentity, device: string) {
    return this.links.remove(device, noticeRecipient(owner));
  }

  private async greeting(recipient: string, browsing?: MessageLocale) {
    const locale =
      (await notificationLocale(this.db, recipient)) ?? browsing ?? 'en';
    return pushPayload({
      title: '1694',
      body: fixedNoticeText('chatTest', locale),
    });
  }

  private require(): PushConfig {
    const push = this.enabled() ? pushConfig(this.config) : null;
    if (!push)
      throw new ServiceUnavailableException(
        'Browser notifications are not configured',
      );
    return push;
  }
}
