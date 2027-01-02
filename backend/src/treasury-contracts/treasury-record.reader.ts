import type { DataSource } from 'typeorm';
import type { KindOfWork } from '../kinds-of-work/kinds-of-work';
import {
  kindOfWorkSql,
  projectRefSql,
} from '../kinds-of-work/kinds-of-work.reader';

/** The tracked contracts are on Mainnet, and every site reads them there (#864, "Preview"). */
export const NETWORK = 'mainnet';

/** Totals by asset, in its smallest unit. */
export type AssetTotals = Record<string, string>;

/** Money that crossed the edge of a contract, or was set aside inside it. */
export type FlowKind =
  | 'withdrawal'
  | 'other_in'
  | 'moved_in'
  | 'paid'
  | 'returned'
  | 'moved_out'
  | 'deposit_out'
  | 'sent_out'
  | 'funded'
  | 'cancelled';

export interface TreasuryMatch {
  ref: string;
  tracking: 'project' | 'contract' | 'wallet';
  instanceId: string | null;
  projectId: string | null;
}

export interface TreasuryContract {
  instanceId: string;
  scriptHash: string;
  label: string | null;
  registryTx: string;
  /** The last read that balanced. Null before the first. */
  readBlock: number | null;
  readAt: string | null;
  /** Set while the last balance check failed. */
  unbalancedSince: string | null;
  held: AssetTotals | null;
  /** Lovelace enacted for the contract and still in its reward account. */
  uncollected: string | null;
  flows: Partial<Record<FlowKind, AssetTotals>>;
  /** What it recorded as sent to or received from each other tracked contract. */
  moves: {
    kind: 'moved_out' | 'moved_in';
    counterparty: string;
    asset: string;
    amount: string;
  }[];
  returns: { txHash: string; time: string; lovelace: string }[];
  /** Every action matched to this contract, whether to a project in it or to all of it. */
  actions: string[];
}

export type TreasuryMilestoneState =
  'scheduled' | 'paused' | 'paid' | 'cancelled' | 'replaced';

export interface TreasuryProject {
  instanceId: string;
  projectId: string;
  title: string | null;
  /** Null until a person has confirmed it (#941). */
  kindOfWork: KindOfWork | null;
  /** Whether the last good reading of Sundae's site lists it (#874). */
  onSundae: boolean;
  flows: Partial<Record<FlowKind, AssetTotals>>;
  paidByMonth: { month: string; lovelace: string }[];
  milestones: {
    position: number;
    asset: string;
    amount: string;
    label: string | null;
    claimFrom: string;
    state: TreasuryMilestoneState;
    changedTx: string;
    changedAt: string;
  }[];
}

export interface TreasuryRecord {
  /** False when no run has ever found a contract: the job is not set up here. */
  tracked: boolean;
  matches: TreasuryMatch[];
  /** Every action behind each matched project, those asked for included. */
  sharing: { ref: string; instanceId: string; projectId: string }[];
  /** The funding cycles of the actions asked for, as `group/cycle`. */
  cycles: { ref: string; cycle: string }[];
  contracts: TreasuryContract[];
  /** The matched projects only. */
  projects: TreasuryProject[];
  /** Actions, among those asked for, that paid a script no known contract explains. */
  unknown: string[];
}

/** Movements with an amount, added up by kind and asset. The conditions are SQL. */
export const flowsSql = (where: string) => `COALESCE((
  SELECT jsonb_object_agg(kind,assets) FROM (
    SELECT kind,jsonb_object_agg(asset,total) AS assets FROM (
      SELECT kind,asset,sum(amount)::text AS total FROM treasury_contract_movement
      WHERE ${where} AND amount IS NOT NULL GROUP BY kind,asset) a GROUP BY kind) k),'{}')`;

/** The milestone rows of one row of `treasury_project`. */
export const milestonesSql = (project: string) => `COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'position',s.position,'asset',s.asset,'amount',s.amount::text,'label',s.label,
    'claimFrom',s.claim_from,'state',s.state,'changedTx',s.changed_tx,'changedAt',t.block_time)
    ORDER BY s.position,s.asset)
  FROM treasury_milestone s JOIN treasury_transaction t
    ON t.network=s.network AND t.instance_id=s.instance_id AND t.tx_hash=s.changed_tx
  WHERE (s.network,s.instance_id,s.funding_output)=(${project}.network,${project}.instance_id,${project}.funding_output)),'[]')`;

/**
 * What the chain says about the contracts and projects these actions were matched to,
 * and about any contract asked for by its ID. One statement, so that a run that saves
 * in between cannot mix two readings.
 */
export async function readTreasuryRecord(
  db: Pick<DataSource, 'query'>,
  refs: readonly string[],
  instanceIds: readonly string[] = [],
): Promise<TreasuryRecord> {
  const [{ record }] = await db.query<{ record: TreasuryRecord }[]>(
    `WITH reviewed AS (
       SELECT action_ref,tracking,instance_id,project_id FROM treasury_action_matches
       WHERE network=$1 AND reviewer IS NOT NULL),
     matches AS (SELECT * FROM reviewed WHERE action_ref=ANY($2::text[])),
     contracts AS (
       SELECT * FROM treasury_contract WHERE network=$1 AND instance_id IS NOT NULL
         AND (instance_id=ANY($3::text[]) OR instance_id IN (SELECT instance_id FROM matches))),
     projects AS (
       SELECT * FROM treasury_project WHERE network=$1
         AND (instance_id,project_id) IN (SELECT instance_id,project_id FROM matches))
     SELECT jsonb_build_object(
       'tracked',EXISTS(SELECT 1 FROM treasury_contract WHERE network=$1),
       'unknown',ARRAY(SELECT first_action_ref FROM treasury_contract
         WHERE network=$1 AND instance_id IS NULL AND first_action_ref=ANY($2::text[])),
       'matches',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'ref',action_ref,'tracking',tracking,'instanceId',instance_id,'projectId',project_id)
           ORDER BY action_ref,project_id,instance_id) FROM matches),'[]'),
       'sharing',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'ref',action_ref,'instanceId',instance_id,'projectId',project_id) ORDER BY action_ref)
         FROM reviewed WHERE (instance_id,project_id) IN (SELECT instance_id,project_id FROM matches)),'[]'),
       'cycles',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'ref',action_id,'cycle',group_slug||'/'||cycle_slug) ORDER BY action_id,group_slug,cycle_slug)
         FROM funding_cycle_actions WHERE action_id=ANY($2::text[])),'[]'),
       'contracts',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'instanceId',c.instance_id,'scriptHash',c.treasury_script_hash,'label',c.label,'registryTx',c.registry_tx,
           'readBlock',c.read_block,'readAt',c.read_at,'unbalancedSince',c.unbalanced_since,
           'held',c.held,'uncollected',c.uncollected::text,
           'flows',${flowsSql('network=$1 AND instance_id=c.instance_id')},
           'moves',COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',kind,'counterparty',counterparty,'asset',asset,'amount',total)
               ORDER BY kind,counterparty,asset)
             FROM (SELECT kind,counterparty,asset,sum(amount)::text AS total FROM treasury_contract_movement
               WHERE network=$1 AND instance_id=c.instance_id AND kind IN ('moved_out','moved_in')
               GROUP BY kind,counterparty,asset) moved),'[]'),
           'returns',COALESCE((SELECT jsonb_agg(jsonb_build_object(
               'txHash',m.tx_hash,'time',t.block_time,'lovelace',m.amount::text)
               ORDER BY t.block_height,t.block_index)
             FROM treasury_contract_movement m JOIN treasury_transaction t USING(network,instance_id,tx_hash)
             WHERE m.network=$1 AND m.instance_id=c.instance_id AND m.kind='returned' AND m.asset='lovelace'),'[]'),
           'actions',ARRAY(SELECT DISTINCT action_ref FROM reviewed WHERE instance_id=c.instance_id ORDER BY 1))
           ORDER BY c.instance_id) FROM contracts c),'[]'),
       'projects',COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'instanceId',p.instance_id,'projectId',p.project_id,'title',p.title,
           'kindOfWork',${kindOfWorkSql({ network: '$1', subject: "'project'", instanceId: 'p.instance_id', ref: projectRefSql('p') })},
           'onSundae',EXISTS(SELECT 1 FROM treasury_sundae_project u
             WHERE u.network=$1 AND u.instance_id=p.instance_id AND u.project_id=p.project_id),
           'flows',${flowsSql('network=$1 AND instance_id=p.instance_id AND funding_output=p.funding_output')},
           'paidByMonth',COALESCE((SELECT jsonb_agg(jsonb_build_object('month',month,'lovelace',total) ORDER BY month)
             FROM (SELECT to_char(t.block_time AT TIME ZONE 'UTC','YYYY-MM') AS month,sum(m.amount)::text AS total
               FROM treasury_contract_movement m JOIN treasury_transaction t USING(network,instance_id,tx_hash)
               WHERE m.network=$1 AND m.instance_id=p.instance_id AND m.funding_output=p.funding_output
                 AND m.kind='paid' AND m.asset='lovelace' GROUP BY 1) months),'[]'),
           'milestones',${milestonesSql('p')})
           ORDER BY p.instance_id,p.project_id,p.funding_output) FROM projects p),'[]')) AS record`,
    [NETWORK, refs, instanceIds],
  );
  return record;
}
