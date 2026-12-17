import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { sendEntityMail, smtpSettings } from './entity-mail-transport';
import { approvalVersion, renderMessage } from './entity-message-copy';
import {
  messageFields,
  messageLocaleSchema,
  type MessageKey,
  type MessageLocale,
} from './entity-message.contract';

/** About 18 hours of retries (backoff caps at one hour); after that the row waits for an operator. */
export const MAX_DELIVERY_ATTEMPTS = 24;

type Pending = {
  id: string;
  key: MessageKey;
  values: Record<string, string>;
  locale: MessageLocale;
  email: string;
  attempts: number;
};

@Injectable()
export class EntityMessageDelivery {
  private readonly logger = new Logger(EntityMessageDelivery.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  @Cron('*/30 * * * * *', { waitForCompletion: true })
  async drain() {
    if (
      !this.runtimeConfig.isEnabled('entity-mail') ||
      this.config.get('ENTITY_MAIL_LAYOUT_APPROVED') !== 'v1'
    )
      return;
    const settings = smtpSettings(this.config);
    if (
      !settings ||
      this.config.get('CLAIM_MAIL_FROM_ADDRESS') !== 'hello@1694.io'
    )
      return;
    const approved = new Set(
      (this.config.get<string>('ENTITY_MAIL_TEXT_APPROVED') ?? '')
        .split(',')
        .map((entry) => entry.trim()),
    );
    const eligible = messageLocaleSchema.options.flatMap((locale) =>
      (Object.keys(messageFields) as MessageKey[]).flatMap((key) => {
        const name = `${locale}:${key}`;
        return approved.has(`${name}:${approvalVersion(locale, key)}`)
          ? [name]
          : [];
      }),
    );
    if (!eligible.length) return;
    try {
      for (
        let count = 0;
        count < 10 && this.runtimeConfig.isEnabled('entity-mail');
        count++
      ) {
        const found = await this.db.transaction(async (m) => {
          const [row] = await m.query<Pending[]>(
            `SELECT id, template_key AS key, template_values AS values, locale, recipient_email AS email, attempts
             FROM entity_messages WHERE sent_at IS NULL AND next_attempt_at <= clock_timestamp()
               AND (locale || ':' || template_key) = ANY($1::text[])
               AND recipient_kind <> 'dispute' AND last_failure_code IS DISTINCT FROM 'invalid_message'
               AND attempts < ${MAX_DELIVERY_ATTEMPTS}
             ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
            [eligible],
          );
          if (!row || !this.runtimeConfig.isEnabled('entity-mail'))
            return false;
          let failure: 'smtp_failed' | 'invalid_message' | null = null;
          let copy: ReturnType<typeof renderMessage> | undefined;
          try {
            if (!z.email().safeParse(row.email).success) throw new Error();
            copy = renderMessage(row.locale, row.key, row.values);
          } catch {
            failure = 'invalid_message';
          }
          if (copy) {
            try {
              await sendEntityMail(settings, {
                ...copy,
                to: row.email,
                messageId: `<entity-message-${row.id}@1694.io>`,
              });
            } catch {
              failure = 'smtp_failed';
            }
          }
          if (failure) {
            const delay = Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7));
            await m.query(
              `UPDATE entity_messages SET attempts=attempts+1, last_failure_code=$2, next_attempt_at=clock_timestamp()+make_interval(secs => $3) WHERE id=$1`,
              [row.id, failure, delay],
            );
          } else {
            await m.query(
              `UPDATE entity_messages SET attempts=attempts+1, last_failure_code=NULL, sent_at=clock_timestamp() WHERE id=$1`,
              [row.id],
            );
          }
          return true;
        });
        if (!found) break;
      }
    } catch {
      this.logger.warn('Entity message delivery could not update the outbox.');
    }
  }
}
