import type { DataSource } from 'typeorm';
import type { ContractSnapshot } from '../actions-proposals/proposal-detail.contract';
import { NETWORK } from './treasury-record.reader';

/** One milestone as the daily job keeps it (#874, `sundae-reading.ts` in queue-backend). */
export interface SundaeMilestone {
  id: string;
  number: number;
  claimFrom: string;
  description: string | null;
  acceptanceCriteria: string | null;
  requiresEvidence: boolean;
  pauseReason: string | null;
  pauseResolution: string | null;
  resumeReason: string | null;
  completions: {
    date: string;
    description: string | null;
    evidence: { label: string | null; url: string | null }[];
  }[];
  approvals: {
    decision: 'Approved' | 'Rejected';
    reason: string | null;
    signerKeyHash: string;
    date: string;
  }[];
}

/** The last good reading of Sundae's site, with the projects of one action. */
export interface SundaeReading {
  readAt: string;
  projects: {
    instanceId: string;
    projectId: string;
    milestones: SundaeMilestone[];
  }[];
}

/** Null while Sundae has never been read. */
export async function readSundaeEvidence(
  db: Pick<DataSource, 'query'>,
  ref: string,
): Promise<SundaeReading | null> {
  const [row] = await db.query<{ reading: SundaeReading }[]>(
    `SELECT jsonb_build_object('readAt',r.read_at,'projects',COALESCE((
       SELECT jsonb_agg(jsonb_build_object(
         'instanceId',p.instance_id,'projectId',p.project_id,'milestones',p.milestones))
       FROM treasury_sundae_project p
       WHERE p.network=r.network AND (p.instance_id,p.project_id) IN (
         SELECT instance_id,project_id FROM treasury_action_matches
         WHERE network=r.network AND reviewer IS NOT NULL AND action_ref=$2)),'[]')) AS reading
     FROM treasury_sundae_reading r WHERE r.network=$1`,
    [NETWORK, ref],
  );
  return row?.reading ?? null;
}

type ChainMilestone = Pick<
  NonNullable<ContractSnapshot['milestones']>[number],
  'id' | 'position' | 'claimFrom'
>;

/**
 * Sundae's entry for each position of a project. After a contract change Sundae's
 * number can be another milestone's position, so the label and claim date decide, and
 * the number only between milestones that share both (#874).
 */
export function matchMilestones<
  S extends Pick<SundaeMilestone, 'id' | 'number' | 'claimFrom'>,
>(
  milestones: readonly ChainMilestone[],
  published: readonly S[],
): Map<number, S> {
  const key = ({ id, claimFrom }: Pick<ChainMilestone, 'id' | 'claimFrom'>) =>
    JSON.stringify([id, Date.parse(claimFrom)]);
  // A milestone that pays in two assets has a row for each.
  const positions = new Map(milestones.map((m) => [m.position, key(m)]));
  const matched = new Map<number, S>();
  for (const [position, wanted] of positions) {
    const twins = [...positions.values()].filter((k) => k === wanted).length;
    const found = published.filter((s) => key(s) === wanted);
    const entry =
      twins === 1 && found.length === 1
        ? found[0]
        : found.find((s) => s.number === position);
    if (entry) matched.set(position, entry);
  }
  return matched;
}

/** What Sundae publishes about a project's milestones. It never holds an amount or a state. */
export interface ProjectEvidence {
  readAt: string;
  /** A milestone that Sundae does not list has no entry. */
  milestones: {
    position: number;
    description: string | null;
    acceptanceCriteria: string | null;
    evidenceRequired: boolean;
    pauseReason: string | null;
    pauseResolution: string | null;
    resumeReason: string | null;
    submissions: {
      date: string;
      description: string | null;
      /** Unchecked text: never a safe address by itself. */
      files: { label: string | null; url: string | null }[];
    }[];
    approvals: SundaeMilestone['approvals'];
  }[];
}

export function projectEvidence(
  reading: SundaeReading,
  { id, instance, milestones }: ContractSnapshot,
): ProjectEvidence {
  const listed = reading.projects.find(
    (p) => p.instanceId === instance && p.projectId === id,
  );
  const matched = matchMilestones(milestones ?? [], listed?.milestones ?? []);
  return {
    readAt: new Date(reading.readAt).toISOString(),
    milestones: [...matched].map(([position, m]) => ({
      position,
      description: m.description,
      acceptanceCriteria: m.acceptanceCriteria,
      evidenceRequired: m.requiresEvidence,
      pauseReason: m.pauseReason,
      pauseResolution: m.pauseResolution,
      resumeReason: m.resumeReason,
      submissions: m.completions.map(({ date, description, evidence }) => ({
        date,
        description,
        files: evidence.map(({ label, url }) => ({ label, url })),
      })),
      approvals: m.approvals.map(
        ({ decision, reason, signerKeyHash, date }) => ({
          decision,
          reason,
          signerKeyHash,
          date,
        }),
      ),
    })),
  };
}
