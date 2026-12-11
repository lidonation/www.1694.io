import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { STAKEHOLDER } from '../action-surveys/action-surveys.contract';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { mapBounded, type GatewayActions } from '../governance/gateway-actions';

type Db = Pick<EntityManager, 'query'>;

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
