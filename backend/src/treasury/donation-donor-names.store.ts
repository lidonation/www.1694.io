import type { DataSource, EntityManager } from 'typeorm';
import type {
  DonationWallet,
  LiveDonorName,
  ProvedDonorName,
} from './donation-donor-names.contract';
import type { TreasuryNetwork } from './treasury-history.types';

const liveProjection = `id::text AS id,network,reference,stake_address AS "stakeAddress",
  drep_profile_id AS "drepProfileId",entity_id AS "entityId",method,proved_at AS "provedAt"`;

/** Internal only: the naming API must authenticate, authorize the source and verify/consume the challenge first. */
export async function replaceDonorName(
  db: DataSource | EntityManager,
  input: ProvedDonorName,
): Promise<LiveDonorName> {
  return db.transaction(async (tx) => {
    // The parent also serializes first inserts, when there is no live name to lock yet.
    const donations = await tx.query<{ epoch: number }[]>(
      `SELECT epoch FROM treasury_movements
      WHERE network=$1 AND reference=$2 AND kind='donation' FOR UPDATE`,
      [input.network, input.reference],
    );
    if (donations.length === 0) throw new Error('Donation not found');
    if (donations.length > 1)
      throw new Error('Donation reference is ambiguous across epochs');
    // Claim-ending triggers take the same source lock before touching names.
    if (input.source.drepProfileId !== undefined)
      await tx.query('SELECT id FROM drep WHERE id=$1 FOR UPDATE', [
        input.source.drepProfileId,
      ]);
    else
      await tx.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        input.source.entityId,
      ]);
    await tx.query(
      `UPDATE donation_donor_names SET removed_at=clock_timestamp(),removal_reason='replaced'
      WHERE network=$1 AND reference=$2 AND stake_address=$3 AND removed_at IS NULL`,
      [input.network, input.reference, input.stakeAddress],
    );
    const [row] = await tx.query<LiveDonorName[]>(
      `INSERT INTO donation_donor_names
        (network,epoch,reference,stake_address,drep_profile_id,entity_id,method,proved_at,challenge_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${liveProjection}`,
      [
        input.network,
        donations[0].epoch,
        input.reference,
        input.stakeAddress,
        input.source.drepProfileId ?? null,
        input.source.entityId ?? null,
        input.method,
        input.provedAt,
        input.challengeId,
      ],
    );
    return row;
  });
}

/** The caller supplies the holder's authenticated stake address; removal needs no naming signature. */
export async function removeDonorName(
  db: Pick<DataSource, 'query'>,
  wallet: DonationWallet,
): Promise<boolean> {
  const rows = await db.query<{ id: string }[]>(
    `WITH removed AS (
      UPDATE donation_donor_names SET removed_at=clock_timestamp(),removal_reason='removed_by_holder'
      WHERE network=$1 AND reference=$2 AND stake_address=$3 AND removed_at IS NULL RETURNING id
    ) SELECT id::text FROM removed`,
    [wallet.network, wallet.reference, wallet.stakeAddress],
  );
  return rows.length > 0;
}

/** No age cutoff: a reader derives "Last confirmed" from provedAt and resolves the current name. */
export function readLiveDonorNames(
  db: Pick<DataSource, 'query'>,
  network: TreasuryNetwork,
  reference: string,
): Promise<LiveDonorName[]> {
  return db.query<LiveDonorName[]>(
    `SELECT ${liveProjection} FROM donation_donor_names
    WHERE network=$1 AND reference=$2 AND removed_at IS NULL ORDER BY stake_address`,
    [network, reference],
  );
}
