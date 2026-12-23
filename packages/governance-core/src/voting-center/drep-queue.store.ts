import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { STAKEHOLDER } from '../../action-surveys/shared/action-surveys.contract';
import {
  surveyKey,
  type GatewaySurveys,
} from '../../action-surveys/shared/gateway-surveys';
import { readActionSummaries } from '../governance-actions/action-summaries';
import { gatewayFailureReason } from '../../action-surveys/shared/gateway-failure';
import { mapBounded, type GatewayActions } from '../governance/gateway-actions';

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
  surveys: GatewaySurveys,
  wanted: { txHash: string; index: number; question: number }[],
): Promise<AnswerRow[]> {
  const reads = await mapBounded(wanted, (s) =>
    surveys.answers(s.txHash, s.index, STAKEHOLDER),
  );
  return wanted
    .flatMap((s, i) =>
      reads[i].rows.flatMap((r) => {
        const option = r.answers?.find(
          (a) => a.tag === 1 && a.question === s.question,
        )?.option;
        return r.counted && r.credential && option !== undefined
          ? [
              {
                survey: surveyKey(s.txHash, s.index),
                credential_kind: r.credential.kind,
                credential_hash: r.credential.hash,
                slot: String(r.slot),
                tx_index: r.tx_index,
                response_index: r.response_index,
                option,
              },
            ]
          : [];
      }),
    )
    .sort(
      (a, b) =>
        Number(BigInt(a.slot) - BigInt(b.slot)) ||
        a.tx_index - b.tx_index ||
        a.response_index - b.response_index,
    );
}

export async function surveyTitle(
  surveys: GatewaySurveys,
  txHash: string,
  index: number,
) {
  const survey = (await surveys.details([{ txHash, index }])).get(
    surveyKey(txHash, index),
  );
  return survey && survey.end_epoch !== null
    ? { title: survey.title ?? null, end_epoch: survey.end_epoch }
    : null;
}
