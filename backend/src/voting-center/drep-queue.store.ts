import type { EntityManager } from 'typeorm';
import {
  TITLE_SQL,
  TYPE_SQL,
} from '../governance-actions/governance-actions.sql';
import { STAKEHOLDER } from '../action-surveys/action-surveys.contract';
import type { Choice } from './drep-queue.contract';

type Db = Pick<EntityManager, 'query'>;

/**
 * Delegation as the live table holds it: a stake address counts for the DRep
 * its newest row names. `addresses` narrows which stake addresses are read.
 */
const currentDelegation = (addresses: string) =>
  `SELECT DISTINCT ON (stake_address) stake_address, drep_id, amount_lovelace
  FROM drep_delegators WHERE ${addresses}
  ORDER BY stake_address, updated_at DESC, drep_id`;

/** A DRep's CIP-119 givenName, or NULL when it is missing or blank. */
export const drepNameSql = (alias: string) =>
  `NULLIF(btrim(COALESCE(${alias}.metadata->'json_metadata'->'body'->'givenName'->>'@value',
    CASE WHEN jsonb_typeof(${alias}.metadata->'json_metadata'->'body'->'givenName')='string'
      THEN ${alias}.metadata->'json_metadata'->'body'->>'givenName' END)),'')`;

export async function drepSummary(db: Db, aliases: string[]) {
  const [row]: {
    name: string | null;
    delegators: number;
    stake: string;
  }[] = await db.query(
    `SELECT (SELECT ${drepNameSql('d')}
        FROM dreps d WHERE d.drep_id = ANY($1) ORDER BY d.updated_at DESC LIMIT 1) AS name,
      count(c.*)::int AS delegators, COALESCE(sum(c.amount_lovelace),0)::text AS stake
    FROM (${currentDelegation('stake_address IN (SELECT stake_address FROM drep_delegators WHERE drep_id = ANY($1))')}) c
    WHERE c.drep_id = ANY($1)`,
    [aliases],
  );
  return row;
}

/** Of these stake addresses, the ones delegated to the DRep now. */
export async function delegatedOf(
  db: Db,
  aliases: string[],
  addresses: string[],
): Promise<Set<string>> {
  if (!addresses.length) return new Set();
  const rows: { stake_address: string }[] = await db.query(
    `SELECT stake_address FROM (${currentDelegation('stake_address = ANY($2)')}) c WHERE c.drep_id = ANY($1)`,
    [aliases, addresses],
  );
  return new Set(rows.map((row) => row.stake_address));
}

export interface ActionFacts {
  id: string;
  title: string | null;
  type: string | null;
  submitted_at: string | null;
  closes_at: string | null;
  withdrawal_lovelace: string | null;
}

export async function actionFacts(db: Db, ids: string[]) {
  const rows: ActionFacts[] = await db.query(
    `SELECT p.id, ${TITLE_SQL} AS title, ${TYPE_SQL} AS type,
      to_char(p.block_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS submitted_at,
      to_char(e.end_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS closes_at,
      CASE WHEN p.governance_type='treasury_withdrawals' THEN p.withdrawal_total_lovelace::text END AS withdrawal_lovelace
    FROM proposals p LEFT JOIN proposal_metadata m ON m.proposal_id=p.id
    LEFT JOIN governance_epochs e ON e.epoch_no=p.expiration_epoch
    WHERE p.id = ANY($1)`,
    [ids],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

export interface VoteRow {
  proposal_id: string;
  vote: Choice;
  tx_hash: string;
  epoch: number | null;
  cast_at: string | null;
  slot: string | null;
  tx_index: number | null;
}

/** The DRep's vote in force on each action: the newest by chain position. */
export async function drepVotes(db: Db, aliases: string[], ids: string[]) {
  const rows: VoteRow[] = await db.query(
    `SELECT DISTINCT ON (proposal_id) proposal_id, lower(vote) AS vote, tx_hash, vote_epoch AS epoch,
      to_char(block_time AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS cast_at,
      block_slot::text AS slot, tx_index
    FROM proposal_votes WHERE voter_role='drep' AND voter = ANY($1) AND proposal_id = ANY($2)
      AND lower(vote) IN ('yes','no','abstain')
    ORDER BY proposal_id, block_slot DESC NULLS LAST, tx_index DESC NULLS LAST, id DESC`,
    [aliases, ids],
  );
  return new Map(rows.map((row) => [row.proposal_id, row]));
}

export interface AnswerRow {
  survey: string;
  credential_kind: 0 | 1;
  credential_hash: string;
  slot: string;
  tx_index: number;
  response_index: number;
  option: number;
}

/**
 * Every counted Stakeholder answer to each survey's Yes/No/Abstain question,
 * oldest first, so the newest per credential at any chain position can be taken.
 */
export async function stakeholderAnswers(
  db: Db,
  surveys: { txHash: string; index: number; question: number }[],
) {
  if (!surveys.length) return [];
  const rows: AnswerRow[] = await db.query(
    `SELECT r.survey_tx_hash || '#' || r.survey_index AS survey, r.credential_kind, r.credential_hash,
      r.slot::text AS slot, r.tx_index, r.response_index, (a->>'option')::int AS option
    FROM unnest($1::text[], $2::int[], $3::int[]) s(tx_hash, survey_index, question)
    JOIN cip179_responses r ON (r.survey_tx_hash, r.survey_index) = (s.tx_hash, s.survey_index)
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.answers)='array' THEN r.answers ELSE '[]' END) a
    WHERE r.counted AND r.role = $4 AND r.credential_hash IS NOT NULL AND r.credential_kind IS NOT NULL
      AND a->>'tag' = '1' AND a->>'question' = s.question::text AND jsonb_typeof(a->'option') = 'number'
    ORDER BY r.slot, r.tx_index, r.response_index`,
    [
      surveys.map((s) => s.txHash),
      surveys.map((s) => s.index),
      surveys.map((s) => s.question),
      STAKEHOLDER,
    ],
  );
  return rows;
}

export async function surveyTitle(db: Db, txHash: string, index: number) {
  const [row]: { title: string | null; end_epoch: number }[] = await db.query(
    `SELECT title, end_epoch FROM cip179_surveys WHERE tx_hash=$1 AND survey_index=$2`,
    [txHash, index],
  );
  return row ?? null;
}

export async function latestTreasury(db: Db, network: string) {
  const [row]: { treasury: string; epoch: number }[] = await db.query(
    `SELECT treasury::text, epoch FROM treasury_epochs WHERE network=$1 AND complete ORDER BY epoch DESC LIMIT 1`,
    [network],
  );
  return row ?? null;
}
