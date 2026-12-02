import { MAX_ADA_SUPPLY_LOVELACE } from '../common/ada-supply';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import type { ChainVoteIdentity } from './vote-chain';
interface Database {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T>;
}

/** Only an exact vote-epoch observation may fill a missing per-vote power. */
export async function historicalVotePower(
  db: Database,
  identity: ChainVoteIdentity,
  epoch: number | null,
): Promise<string | null> {
  const role = identity.voterRole ?? 'drep';
  if (
    role === 'constitutional_committee' ||
    epoch === null ||
    !Number.isSafeInteger(epoch) ||
    epoch < 0
  )
    return null;
  let aliases = [identity.voter];
  if (role === 'drep') {
    try {
      const drep = C.DRep.from_bech32(identity.voter);
      try {
        aliases = [
          ...new Set([
            identity.voter,
            drep.to_bech32(false),
            drep.to_bech32(true),
          ]),
        ];
      } finally {
        drep.free();
      }
    } catch {
      /* Keep exact legacy identifiers; never borrow another voter's stake. */
    }
    const rows = await db.query<Array<{ amount: string }>>(
      `SELECT DISTINCT amount_lovelace::text AS amount FROM drep_epoch_stake
        WHERE drep_id=ANY($1::text[]) AND epoch_no=$2`,
      [aliases, epoch],
    );
    return rows.length === 1 && validVotePower(rows[0].amount)
      ? rows[0].amount
      : null;
  }
  if (/^[a-f0-9]{56}$/i.test(identity.voter))
    aliases.push(
      bech32.encode('pool', bech32.toWords(Buffer.from(identity.voter, 'hex'))),
    );
  else {
    const pool = C.Ed25519KeyHash.from_bech32(identity.voter);
    try {
      aliases.push(pool.to_hex());
    } finally {
      pool.free();
    }
  }
  const rows = await db.query<Array<{ amount: string }>>(
    `SELECT DISTINCT m.amount_lovelace::text AS amount FROM governance_stake_epoch_members m
      JOIN governance_stake_epochs e ON e.body=m.body AND e.epoch_no=m.epoch_no
      WHERE e.complete AND e.body='spo' AND e.epoch_no=$2 AND m.voter=ANY($1::text[])`,
    [aliases, epoch],
  );
  return rows.length === 1 && validVotePower(rows[0].amount)
    ? rows[0].amount
    : null;
}

export function validVotePower(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{1,17}$/.test(value) &&
    BigInt(value) <= MAX_ADA_SUPPLY_LOVELACE
  );
}
