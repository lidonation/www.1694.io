import type { DataSource } from 'typeorm';
import { projectRefSql } from '../kinds-of-work/kinds-of-work.reader';
import type { ProjectEvent } from './tracked-projects.contract';
import {
  flowsSql,
  milestonesSql,
  NETWORK,
  type AssetTotals,
  type TreasuryContract,
  type TreasuryProject,
} from './treasury-record.reader';

/** The first characters of a contract's ID that name it in an address (spec 939). */
export const CONTRACT_KEY_LENGTH = 8;

export interface TrackedProject extends Pick<
  TreasuryProject,
  'instanceId' | 'title' | 'kindOfWork' | 'flows' | 'milestones'
> {
  projectId: string | null;
  vendor: { slug: string; name: string } | null;
  /** The reviewed actions behind it, and how many other projects each pays for. */
  actions: { ref: string; otherProjects: number }[];
  /** It has no ID, and a reviewed action is matched to its contract as a whole. */
  contractMatched: boolean;
  /** Oldest first. */
  history: {
    event: ProjectEvent['event'];
    txHash: string;
    at: string;
    amounts: AssetTotals | null;
  }[];
}

export interface TrackedRecord {
  /** False when no run has ever found a contract: the job is not set up here. */
  tracked: boolean;
  contracts: Pick<
    TreasuryContract,
    'instanceId' | 'label' | 'readBlock' | 'readAt' | 'unbalancedSince'
  >[];
  projects: TrackedProject[];
}

/**
 * Every tracked project except tests, or only those with these keys
 * (`<start of the contract's ID>:<project ID>`). One statement, so that a run that saves
 * in between cannot mix two readings. It reads only what the public API's role may see.
 */
export async function readTrackedProjects(
  db: Pick<DataSource, 'query'>,
  keys: readonly string[] | null = null,
): Promise<TrackedRecord> {
  const [{ record }] = await db.query<{ record: TrackedRecord }[]>(
    `WITH matches AS MATERIALIZED (
       SELECT action_ref,instance_id,project_id,vendor_entity_id,
         count(*) OVER (PARTITION BY action_ref)-1 AS others
       FROM treasury_reviewed_matches WHERE network=$1 AND tracking='project'),
     projects AS (
       SELECT network,instance_id,funding_output,project_id,title FROM treasury_project
       WHERE network=$1 AND NOT is_test
         AND ($2::text[] IS NULL OR left(instance_id,${CONTRACT_KEY_LENGTH})||':'||project_id=ANY($2)))
     SELECT jsonb_build_object(
       'tracked',EXISTS(SELECT 1 FROM treasury_contract WHERE network=$1),
       'contracts',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'instanceId',c.instance_id,'label',c.label,'readBlock',c.read_block,'readAt',c.read_at,
           'unbalancedSince',c.unbalanced_since) ORDER BY c.instance_id)
         FROM treasury_contract c WHERE c.network=$1
           AND c.instance_id IN (SELECT instance_id FROM projects)),'[]'),
       'projects',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'instanceId',p.instance_id,'projectId',p.project_id,'title',p.title,
           'kindOfWork',(SELECT k.kind FROM treasury_confirmed_kinds k WHERE k.network=$1 AND k.subject='project'
             AND k.instance_id=p.instance_id AND k.ref=${projectRefSql('p')}),
           'vendor',(SELECT CASE WHEN count(DISTINCT e.id)=1 THEN
               jsonb_build_object('slug',min(e.slug),'name',min(COALESCE(n.value#>>'{}',e.slug))) END
             FROM matches m JOIN entities e ON e.id=entity_current(m.vendor_entity_id)
             LEFT JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
             WHERE m.instance_id=p.instance_id AND m.project_id=p.project_id),
           'actions',COALESCE((SELECT jsonb_agg(jsonb_build_object('ref',m.action_ref,'otherProjects',m.others)
               ORDER BY m.action_ref)
             FROM matches m WHERE m.instance_id=p.instance_id AND m.project_id=p.project_id),'[]'),
           'contractMatched',p.project_id IS NULL AND EXISTS(SELECT 1 FROM treasury_reviewed_matches w
             WHERE w.network=$1 AND w.tracking='contract' AND w.instance_id=p.instance_id),
           'flows',${flowsSql('network=$1 AND instance_id=p.instance_id AND funding_output=p.funding_output')},
           'milestones',${milestonesSql('p')},
           'history',COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'event',h.kind,'txHash',h.tx_hash,'at',t.block_time,'amounts',h.amounts)
               ORDER BY t.block_height,t.block_index,h.kind)
             FROM (SELECT tx_hash,kind,jsonb_object_agg(asset,total) FILTER (WHERE asset IS NOT NULL) AS amounts
               FROM (SELECT tx_hash,kind,asset,sum(amount)::text AS total FROM treasury_contract_movement
                 WHERE network=$1 AND instance_id=p.instance_id AND funding_output=p.funding_output
                   AND kind IN ('paused','resumed','changed','cancelled')
                 GROUP BY tx_hash,kind,asset) summed GROUP BY tx_hash,kind) h
             JOIN treasury_transaction t ON t.network=$1 AND t.instance_id=p.instance_id AND t.tx_hash=h.tx_hash),'[]'))
           ORDER BY p.instance_id,p.project_id,p.funding_output) FROM projects p),'[]')) AS record`,
    [NETWORK, keys],
  );
  return record;
}

/** The slug an entity answers as now, after a new name or a merge. Null when unknown. */
export async function currentSlug(
  db: Pick<DataSource, 'query'>,
  slug: string,
): Promise<string | null> {
  const [entity] = await db.query<{ slug: string }[]>(
    'SELECT slug FROM entities WHERE id=entity_by_slug($1)',
    [slug],
  );
  return entity?.slug ?? null;
}
