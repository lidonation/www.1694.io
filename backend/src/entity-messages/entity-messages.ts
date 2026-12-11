import { InternalServerErrorException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  messageFields,
  type MessageKey,
  type MessageRecipient,
  type MessageValues,
} from './entity-message.contract';

export class EntityMessages {
  static managers(
    manager: EntityManager,
    entityIds: string[],
    excludeClaimId?: string,
  ) {
    return manager.query<MessageRecipient[]>(
      `SELECT DISTINCT ON (stake_key) 'manager' AS kind, id::text AS reference,
          email, message_locale AS locale
       FROM entity_claims
       WHERE entity_id = ANY($1::text[]) AND state = 'approved'
         AND email_confirmed_at IS NOT NULL AND ($2::uuid IS NULL OR id <> $2)
       ORDER BY stake_key, decided_at DESC NULLS LAST, id`,
      [entityIds, excludeClaimId ?? null],
    );
  }

  /** The decision transaction's UTC date, so every message in one decision shows the same day. */
  static async today(manager: EntityManager) {
    const [{ date }] = await manager.query<{ date: string }[]>(
      `SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD') AS date`,
    );
    return date;
  }

  static async queue<K extends MessageKey>(
    manager: EntityManager,
    key: K,
    recipients: MessageRecipient[],
    values: NoInfer<MessageValues<K>>,
  ) {
    if (!manager.queryRunner?.isTransactionActive)
      throw new Error('Entity messages require a decision transaction');
    if (!recipients.length) return;
    // Pick only contract fields; recipients and the private review audit are never spread into values.
    const input: Record<string, string> = values;
    const payload = Object.fromEntries(
      messageFields[key].map((field) => {
        if (typeof input[field] !== 'string')
          throw new Error('Entity message value missing');
        return [field, input[field]];
      }),
    );
    try {
      await manager.query(
        `INSERT INTO entity_messages(template_key, template_values, recipient_kind, recipient_reference, recipient_email, locale)
       SELECT $1, $2::jsonb, kind, reference, email, locale
       FROM jsonb_to_recordset($3::jsonb) AS recipient(kind text, reference text, email text, locale text)`,
        [key, JSON.stringify(payload), JSON.stringify(recipients)],
      );
    } catch {
      // Do not pass QueryFailedError (which carries the bound payload) to Nest logs.
      throw new InternalServerErrorException(
        'Could not queue the decision message.',
      );
    }
  }
}
