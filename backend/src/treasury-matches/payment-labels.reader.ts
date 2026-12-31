import type { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import type { PaymentLabel } from './payment-labels.contract';

type LabelRow = PaymentLabel & { entryId: string; confirmed: boolean };

/**
 * The confirmed labels of the payments that the gateway returned, by entry ID. An entry that is
 * missing here has no confirmed purpose. A label for any other payment is left out, and logged when there is a logger.
 */
export async function readPaymentLabels(
  db: Pick<DataSource, 'query'>,
  network: string | undefined,
  entryIds: Iterable<string>,
  logger?: Pick<Logger, 'warn'>,
): Promise<Map<string, PaymentLabel>> {
  // The newest row is chosen before `confirmed` is read, so a later file can take a review back.
  const rows = await db.query<LabelRow[]>(
    `SELECT DISTINCT ON (l.entry_id) l.entry_id AS "entryId",l.confirmed,l.purpose,
      l.catalyst_funds AS "catalystFunds",l.sources,l.read_on::text AS "readOn",l.reviewer,
      l.reviewed_on::text AS "reviewedOn",
      CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('slug',e.slug,'name',${ENTITY_NAME_SQL}) END AS entity
    FROM treasury_payment_labels l
    LEFT JOIN entities e ON e.id=entity_current(l.entity_id)
    WHERE l.network=$1
    ORDER BY l.entry_id,l.id DESC`,
    [network],
  );
  const known = new Set(entryIds);
  const unknown = rows.filter(({ entryId }) => !known.has(entryId));
  if (unknown.length)
    logger?.warn(
      `Treasury labels without a payment on ${network}: ${unknown.map(({ entryId }) => entryId).join(', ')}`,
    );
  return new Map(
    rows
      .filter(({ entryId, confirmed }) => confirmed && known.has(entryId))
      .map(({ entryId, confirmed: _, ...label }) => [entryId, label]),
  );
}
