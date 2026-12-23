import { bech32 } from 'bech32';
import {
  candidateFor,
  platformCandidate,
  usable,
  type SurveySource,
} from '../action-surveys/action-survey.store';
import { STAKEHOLDER } from '../../action-surveys/shared/action-surveys.contract';
import {
  surveyKey,
  type SurveyDetail,
} from '../../action-surveys/shared/gateway-surveys';
import type { Candidate } from '../../action-surveys/shared/selection';
import {
  actionRef,
  mapBounded,
  type GatewayActions,
} from '../governance/gateway-actions';
import type { Choice } from './drep-queue.contract';

const choices = ['yes', 'no', 'abstain'] as const;
const ref = /^[0-9a-f]{64}#(0|[1-9][0-9]{0,4})$/;

export interface SignalAnswer {
  action: string;
  choice: Choice;
  slot: string;
  tx_index: number;
}

/** The chain point every signal was read at. */
export interface SignalSnapshot {
  slot: string;
  epoch: number;
}

/** The actions a survey serves: its valid links, or the action our presentation names. */
async function servedActions(
  { surveys, owner }: SurveySource,
  survey: SurveyDetail,
) {
  const linked = survey.linked_actions.flatMap((l) =>
    l.valid ? [{ ref: `${l.tx_hash}#${l.index}`, platform: false }] : [],
  );
  if (linked.length || !owner || survey.owner?.hash !== owner) return linked;
  if (!survey.content_anchor) return [];
  const document = await surveys.contentDocument(survey.content_anchor);
  const named = (document as { governanceActionId?: unknown } | null)
    ?.governanceActionId;
  return typeof named === 'string' && ref.test(named)
    ? [{ ref: named, platform: true }]
    : [];
}

/**
 * A stake address's counted Stakeholder answers, newest first, one per action,
 * as the gateway reads them from the chain now.
 */
export async function readSignals(
  source: SurveySource,
  gateway: GatewayActions,
  address: string,
): Promise<{ snapshot: SignalSnapshot; answers: SignalAnswer[] }> {
  const stake = Buffer.from(bech32.fromWords(bech32.decode(address).words));
  const read = await source.surveys.responses(
    stake[0] >> 4 === 0xe ? 0 : 1,
    stake.subarray(1).toString('hex'),
    STAKEHOLDER,
  );
  if (!read.current) throw new Error('CIP-179 answers are stale');
  const rows = read.rows
    .filter((r) => r.counted && r.survey)
    .sort(
      (a, b) =>
        b.slot - a.slot ||
        b.tx_index - a.tx_index ||
        b.response_index - a.response_index,
    );
  const details = await source.surveys.details(
    rows.map(({ survey }) => ({
      txHash: survey.tx_hash,
      index: survey.index,
    })),
  );
  const served = new Map(
    await mapBounded(
      [...details.values()],
      async (survey) =>
        [
          surveyKey(survey.tx_hash, survey.survey_index),
          await servedActions(source, survey),
        ] as const,
    ),
  );
  const actions = await gateway.byIds([
    ...new Set([...served.values()].flat().map((a) => a.ref)),
  ]);
  const candidates = new Map<string, Candidate | null>();
  const candidate = async (
    survey: SurveyDetail,
    action: string,
    platform: boolean,
  ) => {
    const key = `${surveyKey(survey.tx_hash, survey.survey_index)}>${action}`;
    if (!candidates.has(key)) {
      const expiry = actions.get(action)?.expiration ?? null;
      const found =
        expiry === null
          ? null
          : platform
            ? usable(survey, expiry)
              ? platformCandidate(survey)
              : null
            : await candidateFor(source.surveys, survey, expiry);
      candidates.set(key, found === 'pending' ? null : found);
    }
    return candidates.get(key);
  };
  const selected = new Map<string, SignalAnswer>();
  for (const row of rows) {
    const key = surveyKey(row.survey.tx_hash, row.survey.index);
    const survey = details.get(key);
    if (!survey) continue;
    for (const { ref: action, platform } of served.get(key) ?? []) {
      const known = actions.get(action);
      if (selected.has(action) || !known || actionRef(known) !== action)
        continue;
      const found = await candidate(survey, action, platform);
      if (!found?.roles.includes(STAKEHOLDER)) continue;
      const option = row.answers?.find(
        (a) => a.tag === 1 && a.question === found.question,
      )?.option;
      const choice = choices.find((c) => found.options[c] === option);
      if (choice)
        selected.set(action, {
          action,
          choice,
          slot: String(row.slot),
          tx_index: row.tx_index,
        });
    }
  }
  return {
    snapshot: { slot: String(read.slot), epoch: read.epoch },
    answers: [...selected.values()],
  };
}
