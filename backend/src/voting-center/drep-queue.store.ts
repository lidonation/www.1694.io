import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { STAKEHOLDER } from '../action-surveys/action-surveys.contract';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { mapBounded, type GatewayActions } from '../governance/gateway-actions';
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

/** The newest name among a DRep's ID forms (the array bound at `param`), as a scalar subquery. */
export const latestDrepNameSql = (param: string) =>
  `(SELECT ${drepNameSql('d')} FROM dreps d WHERE d.drep_id = ANY(${param})
    ORDER BY d.updated_at DESC LIMIT 1)`;

export async function drepSummary(db: Db, aliases: string[]) {
  const [row]: {
    name: string | null;
    delegators: number;
    stake: string;
  }[] = await db.query(
    `SELECT ${latestDrepNameSql('$1')} AS name,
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

const logger = new Logger('DrepQueue');

export interface ActionFacts {
  title: string | null;
  type: string | null;
  submittedAt: string | null;
  closesAt: string | null;
  withdrawalLovelace: string | null;
}

/** ISO time to the second, as the queue has always served it. */
const toSecond = (iso: string) => iso.replace(/\.\d{3}Z$/, 'Z');

/**
 * Title, type, submission and closing time of each action, keyed by reference.
 * Closing times are left out when the epoch length cannot be read; the total a
 * treasury withdrawal asks for is read only when `withdrawals` is set.
 */
export async function actionFacts(
  gateway: GatewayActions,
  refs: string[],
  epoch: number,
  { withdrawals = false }: { withdrawals?: boolean } = {},
): Promise<Map<string, ActionFacts>> {
  const summaries = await readActionSummaries(gateway, refs, epoch);
  const expiries = [...summaries.values()].flatMap((s) =>
    s.expirationEpoch === null ? [] : [s.expirationEpoch],
  );
  const bounds = await gateway.epochBounds(expiries).catch((error) => {
    logger.warn(
      `Action closing times unavailable (${gatewayFailureReason(error)})`,
    );
    return new Map<number, { end: string }>();
  });
  const totals = new Map<string, string>();
  if (withdrawals) {
    const treasury = [...summaries.values()].filter(
      (s) => s.governanceType === 'treasury_withdrawals',
    );
    const unavailable = (error: unknown): never => {
      logger.warn(
        `Treasury withdrawal unavailable (${gatewayFailureReason(error)})`,
      );
      throw new ServiceUnavailableException(
        'Treasury withdrawal is unavailable',
      );
    };
    const actions = await gateway
      .byIds(treasury.map((s) => s.ref))
      .catch(unavailable);
    const sums = await mapBounded(treasury, async (s) => {
      try {
        const action = actions.get(s.ref);
        if (!action) throw new Error('action not listed');
        const rows = await gateway.withdrawals(action);
        return rows.reduce((sum, w) => sum + BigInt(w.amountLovelace), 0n);
      } catch (error) {
        return unavailable(error);
      }
    });
    treasury.forEach((s, i) => totals.set(s.ref, sums[i].toString()));
  }
  return new Map(
    [...summaries.values()].map((s) => {
      const end =
        s.expirationEpoch === null ? undefined : bounds.get(s.expirationEpoch);
      return [
        s.ref,
        {
          title: s.title,
          type: s.type,
          submittedAt: s.submittedAt && toSecond(s.submittedAt),
          closesAt: end ? toSecond(end.end) : null,
          withdrawalLovelace: totals.get(s.ref) ?? null,
        },
      ];
    }),
  );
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
