import { isDeepStrictEqual } from 'node:util';
import { labelFileSchema } from './payment-labels.contract';

/**
 * Adds the labels of one dated file and returns how many were added. The newest label of an entry
 * is the current one, so a correction is a new file with only the entries that change.
 */
export async function loadPaymentLabels(
  db: { query(sql: string, parameters: unknown[]): Promise<unknown> },
  file: string,
  input: unknown,
): Promise<number> {
  const { network, entries } = labelFileSchema.parse(input);
  const labels = entries
    .map((entry) => ({
      entry_id: entry.id,
      purpose: entry.purpose,
      catalyst_funds: entry.catalystFunds,
      entity_id: entry.entityId ?? null,
      sources: entry.sources,
      read_on: entry.readAt,
      reviewer: entry.checkedBy,
      reviewed_on: entry.checkedAt,
    }))
    .sort((a, b) => (a.entry_id < b.entry_id ? -1 : 1));
  const loaded = (await db.query(
    `SELECT entry_id,purpose,catalyst_funds,entity_id,sources,read_on::text,reviewer,reviewed_on::text
     FROM treasury_payment_labels WHERE network=$1 AND file=$2 ORDER BY entry_id COLLATE "C"`,
    [network, file],
  )) as typeof labels;
  if (loaded.length) {
    if (isDeepStrictEqual(loaded, labels)) return 0;
    throw new Error(
      `${file} has changed since it was loaded. Put the correction in a new dated file.`,
    );
  }
  await db.query(
    `INSERT INTO treasury_payment_labels
      (network,file,entry_id,purpose,catalyst_funds,entity_id,sources,read_on,reviewer,reviewed_on)
    SELECT $1,$2,l.* FROM jsonb_to_recordset($3::jsonb) AS l(entry_id text,purpose text,catalyst_funds int[],
      entity_id text,sources jsonb,read_on date,reviewer text,reviewed_on date)`,
    [network, file, JSON.stringify(labels)],
  );
  return labels.length;
}
