import { bech32 } from 'bech32';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from '../drep/gateway-drep-names';
import { committeeReadNetwork } from '../governance/committee-epoch';
import { snapshotId } from './survey-stake-snapshot';
import type { publicResponse } from './survey-response-record';

type Row = ReturnType<typeof publicResponse>;
const nameRows = z.array(
  z.object({ id: z.string(), name: z.string().nullable() }),
);

function nameKey(row: Row) {
  const { credential, role, epoch } = row;
  if (!credential) return null;
  if (role === 0) return snapshotId(role, credential);
  if (role === 1 && credential.kind === 0) return snapshotId(role, credential);
  if (role !== 2 || epoch === null) return null;
  const bytes = Buffer.concat([
    Buffer.from([2 + credential.kind]),
    Buffer.from(credential.hash, 'hex'),
  ]);
  return `${epoch}:${bech32.encode('cc_hot', bech32.toWords(bytes))}`;
}

export async function surveyResponseNames(
  rows: readonly Row[],
  db: DataSource,
  chain: BlockfrostService,
) {
  const keys = [...new Set(rows.map(nameKey).filter((key) => key !== null))];
  const pools = keys.filter((id) => id.startsWith('pool1'));
  const dReps = keys.filter((id) => id.startsWith('drep1'));
  const committee = keys.filter((id) => id.includes(':'));
  const network = committeeReadNetwork();
  const [poolResult, drepResult, committeeResult] = await Promise.allSettled([
    pools.length
      ? db
          .query<unknown>(
            `
      SELECT pool_id AS id, COALESCE(NULLIF(name, ''), NULLIF(ticker, '')) AS name
        FROM governance_pool_metadata WHERE pool_id = ANY($1::text[])`,
            [pools],
          )
          .then((value) => nameRows.parse(value))
      : [],
    dReps.length
      ? gatewayDrepNames(chain, dReps)
      : new Map<string, string | null>(),
    network && committee.length
      ? db
          .query<unknown>(
            `
      SELECT wanted.id, MIN(names.name) AS name
        FROM unnest($1::text[]) AS wanted(id)
        JOIN committee_epoch_members AS members
          ON members.network = $2 AND members.epoch_no = split_part(wanted.id, ':', 1)::int
          AND (members.hot_credential = split_part(wanted.id, ':', 2)
            OR split_part(wanted.id, ':', 2) = ANY(members.voter_aliases))
        JOIN committee_member_names AS names
          ON names.network = members.network AND names.cold_credential = members.cold_credential
          AND members.epoch_no BETWEEN names.start_epoch AND names.end_epoch
        GROUP BY wanted.id HAVING count(*) = 1`,
            [committee, network],
          )
          .then((value) => nameRows.parse(value))
      : [],
  ]);
  const names = new Map(
    drepResult.status === 'fulfilled' ? drepResult.value : [],
  );
  for (const result of [poolResult, committeeResult]) {
    if (result.status === 'fulfilled')
      for (const { id, name } of result.value) names.set(id, name);
  }
  return (row: Row) => names.get(nameKey(row) ?? '') ?? null;
}
