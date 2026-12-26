import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { databaseFailure } from '../common/database-failure';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import {
  ChatDelivery,
  type ChatRun,
  type ChatSend,
  type ChatDigests,
  type SkipReason,
} from './chat-delivery';
import { CHAT_CHANNELS, type ChatChannel } from './shared/chat-channels';
import {
  digestText,
  emailJob,
  foldDigests,
  waitsForDigest,
} from './email-digest';
import { sendDiscord } from './shared/discord-send';
import { emailConfig, emailParts, sendEmail } from './shared/email';
import { PushLinks } from './shared/push-links';
import { sendSignal, signalConfig } from './shared/signal';
import { siteOrigin } from './shared/site-origin';
import { pushConfig } from './shared/web-push';
import {
  readSignalReplies,
  SignalInboxUnread,
  type SignalReplies,
} from './signal-replies';
import { sendTelegram } from './telegram';

type Skipped = { skipped: SkipReason };

/** Sends one channel's messages. A run that left work undone fails its job (#807). */
@Injectable()
export abstract class ChatWorker extends WorkerHost {
  protected abstract readonly channel: ChatChannel;

  constructor(
    @InjectDataSource('default') protected readonly db: DataSource,
    protected readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly settings: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super();
  }

  /** The channel's send call, or null while its credentials are missing. */
  protected abstract sender(): ChatSend | null;

  protected readonly digests?: ChatDigests;

  async process(): Promise<ChatRun | Skipped> {
    const enabled = () => this.settings.isEnabled('adder-notifications');
    if (!enabled()) return { skipped: 'switched-off' };
    const send = this.sender();
    if (!send) return { skipped: 'not-configured' };
    const { label } = CHAT_CHANNELS[this.channel];
    const run = await new ChatDelivery(
      this.db,
      this.channel,
      siteOrigin(this.config),
      undefined,
      this.digests,
    )
      .deliver(enabled, send)
      .catch((error: unknown) => {
        throw databaseFailure(label, error);
      });
    if ('skipped' in run || !(run.unreachable || run.parked)) return run;
    throw new Error(
      `${label}: ${run.unreachable} could not reach the provider, ${run.parked} used the last attempt, ${run.sent} sent`,
    );
  }
}

@Processor(Queues.TELEGRAM_MESSAGES, { metrics: WORKER_METRICS })
export class TelegramWorker extends ChatWorker {
  protected readonly channel = 'telegram';

  protected sender(): ChatSend | null {
    const token = this.config.get<string>('NOTIFICATION_TELEGRAM_BOT_TOKEN');
    return token ? (chat, text) => sendTelegram(token, chat, text) : null;
  }
}

@Processor(Queues.DISCORD_MESSAGES, { metrics: WORKER_METRICS })
export class DiscordWorker extends ChatWorker {
  protected readonly channel = 'discord';

  protected sender(): ChatSend | null {
    const token = this.config.get<string>('NOTIFICATION_DISCORD_BOT_TOKEN');
    return token ? (user, text) => sendDiscord(token, user, text) : null;
  }
}

@Processor(Queues.SIGNAL_MESSAGES, { metrics: WORKER_METRICS })
export class SignalWorker extends ChatWorker {
  protected readonly channel = 'signal';

  protected sender(): ChatSend | null {
    const signal = signalConfig(this.config);
    return signal ? (account, text) => sendSignal(signal, account, text) : null;
  }
}

/** Sends notification email, and what is due of the daily summaries (#768). */
@Processor(Queues.EMAIL_MESSAGES, { metrics: WORKER_METRICS })
export class EmailWorker extends ChatWorker {
  protected readonly channel = 'email';
  protected readonly digests = { waits: waitsForDigest, fold: foldDigests };

  protected sender(): ChatSend | null {
    const email = emailConfig(this.config);
    if (!email) return null;
    return async (to, message, { id, locale }) => {
      const job = await emailJob(this.db, id);
      if (!job) return false;
      const content = job.digest
        ? await digestText(this.db, id, locale, email.site)
        : message;
      if (content === null) return false;
      return sendEmail(email, {
        to,
        ...emailParts(content),
        locale,
        unsubscribeId: job.unsubscribeId,
        messageId: `<notification-${id}@1694.io>`,
      });
    };
  }
}

@Processor(Queues.PUSH_MESSAGES, { metrics: WORKER_METRICS })
export class PushWorker extends ChatWorker {
  protected readonly channel = 'push';

  protected sender(): ChatSend | null {
    const push = pushConfig(this.config);
    const links = new PushLinks(this.db);
    return push ? (device, payload) => links.send(push, device, payload) : null;
  }
}

/** Reads the replies people send to the 1694 number to link their Signal account. */
@Injectable()
@Processor(Queues.SIGNAL_REPLIES, { metrics: WORKER_METRICS })
export class SignalRepliesWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly settings: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super();
  }

  async process(): Promise<SignalReplies | Skipped> {
    if (!this.settings.isEnabled('adder-notifications'))
      return { skipped: 'switched-off' };
    const signal = signalConfig(this.config);
    if (!signal) return { skipped: 'not-configured' };
    const replies = await readSignalReplies(this.db, signal).catch(
      (error: unknown) => {
        throw error instanceof SignalInboxUnread
          ? error
          : databaseFailure('Signal replies', error);
      },
    );
    if ('skipped' in replies || !(replies.notLinked || replies.unconfirmed))
      return replies;
    throw new Error(
      `Signal replies: ${replies.linked} linked, ${replies.notLinked} not linked, ${replies.unconfirmed} not told`,
    );
  }
}
