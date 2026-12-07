import { HttpException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

export type EntityClaimRateKind = 'code' | 'submit' | 'email' | 'tie_request';

/** Each action has its own budget. A rejected request still uses one attempt. */
export async function consumeEntityClaimRate(
  db: DataSource,
  stakeKey: string,
  kind: EntityClaimRateKind,
) {
  await db.transaction(async (m) => {
    await m.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [
      stakeKey,
      `entity-claim-${kind}`,
    ]);
    await m.query(
      `DELETE FROM entity_claim_rate_event WHERE created_at<=clock_timestamp()-interval '60 seconds'`,
    );
    const [{ count }] = await m.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM entity_claim_rate_event WHERE stake_key=$1 AND kind=$2`,
      [stakeKey, kind],
    );
    if (count >= (kind === 'email' ? 1 : 5))
      throw new HttpException(
        'You are doing that too quickly. Wait a minute and try again.',
        429,
      );
    await m.query(
      'INSERT INTO entity_claim_rate_event(stake_key,kind) VALUES($1,$2)',
      [stakeKey, kind],
    );
  });
}
