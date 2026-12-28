import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Payout, PayoutComparison } from './payout-comparison';
import type { SundaeInstance } from './sundae-reading';

export interface DifferenceAlert {
  instance: string;
  projectId: string;
  asset: string;
  chain: string | null;
  sundae: string | null;
}

/** Sundae's tables. They are never joined into a chain figure (#864). */
@Injectable()
export class SundaeStore {
  constructor(private readonly db: DataSource) {}

  /**
   * Replaces the last good reading. A budget that had projects and now has none is a
   * broken answer, not a removal, so nothing is saved.
   */
  async save(
    network: string,
    instances: readonly SundaeInstance[],
  ): Promise<void> {
    const projects = instances.flatMap(({ instanceId, projects }) =>
      projects.map((p) => ({
        network,
        instance_id: instanceId,
        project_id: p.projectId,
        title: p.title,
        description: p.description,
        vendor_name: p.vendorName,
        contract_url: p.contractUrl,
        milestones: p.milestones.map(({ published }) => published),
      })),
    );
    await this.db.transaction(async (db) => {
      await db.query(
        `INSERT INTO treasury_sundae_reading(network,read_at) VALUES($1,now())
         ON CONFLICT(network) DO UPDATE SET read_at=EXCLUDED.read_at`,
        [network],
      );
      const lost = await db.query<{ id: string }[]>(
        `SELECT DISTINCT instance_id AS id FROM treasury_sundae_project
         WHERE network=$1 AND instance_id<>ALL($2::text[]) ORDER BY id`,
        [network, [...new Set(projects.map((p) => p.instance_id))]],
      );
      if (lost.length)
        throw new Error(
          `Sundae lists no projects any more in ${lost.map(({ id }) => id).join(', ')}`,
        );
      await db.query(`DELETE FROM treasury_sundae_project WHERE network=$1`, [
        network,
      ]);
      await db.query(
        `INSERT INTO treasury_sundae_project
         SELECT * FROM jsonb_populate_recordset(NULL::treasury_sundae_project,$1)`,
        [JSON.stringify(projects)],
      );
    });
  }

  /**
   * What the chain paid each project of these contracts, up to an hour before they were
   * last read. A contract with no reading that balances is left out.
   */
  async chainPayouts(
    network: string,
    instanceIds: readonly string[],
  ): Promise<{ instanceIds: string[]; until: Date; payouts: Payout[] }> {
    const [row] = await this.db.query<
      { instanceIds: string[]; until: Date; payouts: Payout[] }[]
    >(
      `WITH contract AS (
         SELECT instance_id,read_at FROM treasury_contract
         WHERE network=$1 AND instance_id=ANY($2::text[]) AND read_at IS NOT NULL AND unbalanced_since IS NULL),
       cutoff AS (SELECT COALESCE(min(read_at),now())-interval '1 hour' AS until FROM contract)
       SELECT until,ARRAY(SELECT instance_id FROM contract ORDER BY 1) AS "instanceIds",
         COALESCE((SELECT jsonb_agg(p) FROM (
           SELECT p.instance_id AS "instanceId",p.project_id AS "projectId",
                  paid.asset,COALESCE(sum(paid.amount),0)::text AS amount
           FROM contract JOIN treasury_project p ON p.network=$1 AND p.instance_id=contract.instance_id
           LEFT JOIN (treasury_contract_movement paid
             JOIN treasury_transaction t USING(network,instance_id,tx_hash))
             ON paid.network=$1 AND paid.instance_id=p.instance_id AND paid.funding_output=p.funding_output
               AND paid.kind='paid' AND t.block_time<=cutoff.until
           WHERE p.project_id IS NOT NULL
           GROUP BY p.instance_id,p.project_id,paid.asset) p),'[]') AS payouts
       FROM cutoff`,
      [network, instanceIds],
    );
    return row;
  }

  /**
   * Records what differs now in these contracts, and closes what no longer does. A
   * project that still waits keeps its row as it is.
   */
  async saveDifferences(
    network: string,
    instanceIds: readonly string[],
    { differences, waiting }: PayoutComparison,
  ): Promise<void> {
    const rows = JSON.stringify(
      differences.map((d) => ({
        instance_id: d.instanceId,
        project_id: d.projectId,
        asset: d.asset,
        chain_amount: d.chain?.toString() ?? null,
        sundae_amount: d.sundae?.toString() ?? null,
        review_note: d.reviewNote,
      })),
    );
    await this.db.transaction(async (db) => {
      await db.query(
        `UPDATE treasury_sundae_difference d SET resolved_at=now(),alerted_gap=NULL
         WHERE network=$1 AND instance_id=ANY($2::text[]) AND resolved_at IS NULL AND NOT EXISTS (
           SELECT 1 FROM jsonb_populate_recordset(NULL::treasury_sundae_difference,$3) n
           WHERE (n.instance_id,n.project_id,n.asset)=(d.instance_id,d.project_id,d.asset))
         AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset($4) w("instanceId" text,"projectId" text)
           WHERE (w."instanceId",w."projectId")=(d.instance_id,d.project_id))`,
        [network, instanceIds, rows, JSON.stringify(waiting)],
      );
      await db.query(
        `INSERT INTO treasury_sundae_difference AS d
           (network,instance_id,project_id,asset,chain_amount,sundae_amount,review_note)
         SELECT $1,instance_id,project_id,asset,chain_amount,sundae_amount,review_note
         FROM jsonb_populate_recordset(NULL::treasury_sundae_difference,$2)
         ON CONFLICT(network,instance_id,project_id,asset) DO UPDATE SET
           chain_amount=EXCLUDED.chain_amount,sundae_amount=EXCLUDED.sundae_amount,
           review_note=EXCLUDED.review_note,seen_at=now(),resolved_at=NULL,
           first_seen_at=CASE WHEN d.resolved_at IS NULL THEN d.first_seen_at ELSE now() END`,
        [network, rows],
      );
    });
  }

  /**
   * Hands over the differences nobody was told about, all at once. They stay due unless
   * `deliver` says they were sent.
   */
  async deliverAlerts(
    network: string,
    deliver: (alerts: DifferenceAlert[]) => Promise<boolean>,
  ): Promise<boolean> {
    return this.db.transaction(async (db) => {
      const due = `resolved_at IS NULL AND review_note IS NULL AND alerted_gap IS DISTINCT FROM gap`;
      const alerts = await db.query<DifferenceAlert[]>(
        `SELECT COALESCE((SELECT label FROM treasury_contract c
                  WHERE c.network=d.network AND c.instance_id=d.instance_id),instance_id) AS instance,
                project_id AS "projectId",asset,chain_amount::text AS chain,sundae_amount::text AS sundae
         FROM treasury_sundae_difference d WHERE network=$1 AND ${due}
         ORDER BY instance_id,project_id,asset FOR UPDATE`,
        [network],
      );
      if (!alerts.length) return true;
      if (!(await deliver(alerts))) return false;
      await db.query(
        `UPDATE treasury_sundae_difference SET alerted_gap=gap WHERE network=$1 AND ${due}`,
        [network],
      );
      return true;
    });
  }
}
