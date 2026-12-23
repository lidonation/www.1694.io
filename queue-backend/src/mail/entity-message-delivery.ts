import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { approvalVersion, renderMessage } from './entity-message-copy';
import {
  MailRefused,
  sendEntityMail,
  smtpSettings,
} from './shared/entity-mail-transport';
import {
  messageFields,
  messageLocaleSchema,
  type MessageKey,
  type MessageLocale,
} from '../governance-core/entity-messages/entity-message.contract';

/** About 18 hours of retries (backoff caps at one hour); after that the row waits for an operator. */
export const MAX_DELIVERY_ATTEMPTS = 24;
const BATCH = 10;

type Pending = {
  id: string;
  key: MessageKey;
  values: Record<string, string>;
  locale: MessageLocale;
  email: string;
  attempts: number;
};
type Outcome = 'sent' | 'refused' | 'unreachable' | 'invalid';
type SmtpSettings = NonNullable<ReturnType<typeof smtpSettings>>;

/** Why a run sent nothing although nothing went wrong. */
export type EntityMailSkip =
  | 'switched-off'
  | 'layout-not-approved'
  | 'not-configured'
  | 'sender-not-approved'
  | 'text-not-approved'
  | 'nothing-due';

/** Counts only: every dashboard user sees them. */
export type EntityMailRun = {
  sent: number;
  /** Not sent; tried again later. */
  retrying: number;
  /** Given up on until an operator looks: the last attempt was used, or the row cannot be sent. */
  parked: number;
  /** How many of the two above could not reach the mail server. */
  unreachable: number;
  /** Waiting for their text to be approved. */
  held: number;
};

const textNames = messageLocaleSchema.options.flatMap((locale) =>
  (Object.keys(messageFields) as MessageKey[]).map((key) => ({
    name: `${locale}:${key}`,
    approval: `${locale}:${key}:${approvalVersion(locale, key)}`,
  })),
);

/** Sends the entity messages the backend records with each decision. */
export class EntityMessageDelivery {
  constructor(
    private readonly db: Pick<DataSource, 'query' | 'transaction'>,
    private readonly config: ConfigService,
    private readonly settings: { isEnabled(id: 'entity-mail'): boolean },
  ) {}

  private enabled() {
    return this.settings.isEnabled('entity-mail');
  }

  async drain(): Promise<EntityMailRun | { skipped: EntityMailSkip }> {
    if (!this.enabled()) return { skipped: 'switched-off' };
    if (this.config.get('ENTITY_MAIL_LAYOUT_APPROVED') !== 'v1')
      return { skipped: 'layout-not-approved' };
    const smtp = smtpSettings(this.config);
    if (!smtp) return { skipped: 'not-configured' };
    if (this.config.get('CLAIM_MAIL_FROM_ADDRESS') !== 'hello@1694.io')
      return { skipped: 'sender-not-approved' };
    const approved = new Set(
      (this.config.get<string>('ENTITY_MAIL_TEXT_APPROVED') ?? '')
        .split(',')
        .map((entry) => entry.trim()),
    );
    const eligible = textNames
      .filter(({ approval }) => approved.has(approval))
      .map(({ name }) => name);
    if (!eligible.length) return { skipped: 'text-not-approved' };

    const run = { sent: 0, retrying: 0, parked: 0, unreachable: 0, held: 0 };
    let tried = 0;
    while (tried < BATCH && this.enabled()) {
      const row = await this.sendNext(smtp, eligible);
      if (!row) break;
      tried++;
      if (row.outcome === 'sent') run.sent++;
      else if (
        row.outcome === 'invalid' ||
        row.attempts >= MAX_DELIVERY_ATTEMPTS
      )
        run.parked++;
      else run.retrying++;
      if (row.outcome === 'unreachable') run.unreachable++;
    }
    if (!tried && !this.enabled()) return { skipped: 'switched-off' };
    if (eligible.length < textNames.length)
      run.held = await this.held(eligible);
    return tried || run.held ? run : { skipped: 'nothing-due' };
  }

  /** Sends one due message. Its row stays locked meanwhile, so no other pod can send it. */
  private sendNext(smtp: SmtpSettings, eligible: string[]) {
    return this.db.transaction(async (m) => {
      const [row] = await m.query<Pending[]>(
        `SELECT id, template_key AS key, template_values AS values, locale, recipient_email AS email, attempts
         FROM entity_messages WHERE sent_at IS NULL AND next_attempt_at <= clock_timestamp()
           AND (locale || ':' || template_key) = ANY($1::text[])
           AND recipient_kind <> 'dispute' AND last_failure_code IS DISTINCT FROM 'invalid_message'
           AND attempts < ${MAX_DELIVERY_ATTEMPTS}
         ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [eligible],
      );
      if (!row || !this.enabled()) return null;
      const outcome = await this.send(smtp, row);
      if (outcome === 'sent') {
        await m.query(
          `UPDATE entity_messages SET attempts=attempts+1, last_failure_code=NULL, sent_at=clock_timestamp() WHERE id=$1`,
          [row.id],
        );
      } else {
        const delay = Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7));
        await m.query(
          `UPDATE entity_messages SET attempts=attempts+1, last_failure_code=$2, next_attempt_at=clock_timestamp()+make_interval(secs => $3) WHERE id=$1`,
          [
            row.id,
            outcome === 'invalid' ? 'invalid_message' : 'smtp_failed',
            delay,
          ],
        );
      }
      return { outcome, attempts: row.attempts + 1 };
    });
  }

  private async send(smtp: SmtpSettings, row: Pending): Promise<Outcome> {
    let copy: ReturnType<typeof renderMessage>;
    try {
      if (!z.email().safeParse(row.email).success) return 'invalid';
      copy = renderMessage(row.locale, row.key, row.values);
    } catch {
      return 'invalid';
    }
    try {
      await sendEntityMail(smtp, {
        ...copy,
        to: row.email,
        messageId: `<entity-message-${row.id}@1694.io>`,
      });
      return 'sent';
    } catch (error) {
      return error instanceof MailRefused ? 'refused' : 'unreachable';
    }
  }

  private async held(eligible: string[]) {
    const [{ held }] = await this.db.query<{ held: number }[]>(
      `SELECT count(*)::int AS held FROM entity_messages
       WHERE sent_at IS NULL AND (locale || ':' || template_key) <> ALL($1::text[])
         AND recipient_kind <> 'dispute' AND last_failure_code IS DISTINCT FROM 'invalid_message'
         AND attempts < ${MAX_DELIVERY_ATTEMPTS}`,
      [eligible],
    );
    return held;
  }
}
