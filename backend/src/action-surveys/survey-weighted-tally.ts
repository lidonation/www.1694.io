import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import type {
  GatewaySurveys,
  SurveyDetail,
  SurveyResponse,
} from './gateway-surveys';
import {
  readSurveyStake,
  snapshotId,
  stakeRoles,
  type StakeRole,
} from './survey-stake-snapshot';
import {
  integerSqrt,
  weightedFigures,
  type WeightedAnswer,
} from './survey-weighted-figures';
import type { SurveyWeightMeasure } from './surveys-read.contract';

const sources = {
  0: 'drep_voting_power',
  1: 'pool_active_stake',
  3: 'stakeholder_stake',
} as const;
const supported = (tag: number) => tag >= 1 && tag <= 6;
const isStakeRole = (role: number): role is StakeRole =>
  stakeRoles.some((value) => value === role);
const MAX_COUNTED = 10_000;
type Tally = Awaited<ReturnType<GatewaySurveys['tally']>>;
type Detail = Awaited<ReturnType<GatewaySurveys['detail']>>;

export async function weightSurveyTally(
  gateway: GatewaySurveys,
  read: BlockfrostService['readGatewayGovernance'],
  detail: Detail,
  tally: Tally,
  measure: SurveyWeightMeasure,
) {
  const { data: survey } = detail;
  const withoutWeighting = () => ({
    ...tally,
    data: {
      ...tally.data,
      roles: tally.data.roles.map((row) => ({ ...row, weighted: false })),
    },
  });
  if (
    !survey.valid ||
    survey.cancellation !== null ||
    tally.data.phase === 'sealed'
  )
    return withoutWeighting();

  const roles = new Map(
    tally.data.roles
      .filter(
        ({ role, questions }) =>
          isStakeRole(role) && questions.some((q) => supported(q.type_tag)),
      )
      .map((row) => [row.role, row]),
  );
  const active = [...roles.values()].some((row) => row.answered > 0);
  if (!active) return withoutWeighting();
  const unavailable = () =>
    new ServiceUnavailableException('Survey weighting is unavailable');
  if (tally.epoch !== detail.epoch || tally.data.answers_counted > MAX_COUNTED)
    throw unavailable();
  const questions: SurveyDetail['questions'] = survey.questions;
  const definitions = new Map(
    questions.map((q) => [q.question_index, q] as const),
  );

  try {
    const ids: Record<StakeRole, Set<string>> = {
      0: new Set(),
      1: new Set(),
      3: new Set(),
    };
    const rows: {
      role: StakeRole;
      id: string;
      answers: NonNullable<SurveyResponse['answers']>;
    }[] = [];
    const seen = new Set<string>();
    const observed = new Map<number, number>();
    let scanned = 0;
    let after: string | null = null;
    do {
      const page = await gateway.responsePage(
        survey.tx_hash,
        survey.survey_index,
        {
          counted: 'true',
          latest: 'true',
          ...(after && { after }),
        },
      );
      scanned += page.data.length;
      if (
        page.epoch !== tally.epoch ||
        page.slot !== tally.slot ||
        scanned > tally.data.answers_counted ||
        (page.next_cursor && (seen.has(page.next_cursor) || !page.data.length))
      )
        throw unavailable();
      after = page.next_cursor;
      if (after) seen.add(after);
      for (const row of page.data) {
        if (
          !row.counted ||
          !row.is_latest ||
          row.role === null ||
          row.role === undefined ||
          !row.credential ||
          !row.answers
        )
          throw unavailable();
        if (!isStakeRole(row.role) || !roles.has(row.role)) continue;
        if (row.role === 1 && row.credential.kind !== 0) throw unavailable();
        const answered = new Set<number>();
        for (const { question, tag } of row.answers) {
          if (
            answered.has(question) ||
            definitions.get(question)?.type_tag !== tag
          )
            throw unavailable();
          answered.add(question);
        }
        const id = snapshotId(row.role, row.credential);
        if (ids[row.role].has(id)) throw unavailable();
        ids[row.role].add(id);
        observed.set(row.role, (observed.get(row.role) ?? 0) + 1);
        rows.push({
          role: row.role,
          id,
          answers: row.answers.filter((answer) => supported(answer.tag)),
        });
      }
    } while (after);
    if (
      scanned !== tally.data.answers_counted ||
      [...roles.values()].some(
        (row) => (observed.get(row.role) ?? 0) !== row.answered,
      )
    )
      throw unavailable();

    const { epoch, live, powers, totals } = await readSurveyStake(
      read,
      ids,
      survey.end_epoch,
      tally.epoch,
    );
    const byRole = new Map<StakeRole, Map<number, WeightedAnswer[]>>();
    const responded = new Map<StakeRole, bigint>();
    for (const { role, id, answers } of rows) {
      const stake = powers[role].get(id) ?? 0n;
      responded.set(role, (responded.get(role) ?? 0n) + stake);
      const weight = measure === 'sqrt' ? integerSqrt(stake) : stake;
      const questions = byRole.get(role) ?? new Map<number, WeightedAnswer[]>();
      for (const answer of answers) {
        const list = questions.get(answer.question) ?? [];
        list.push({ answer, weight });
        questions.set(answer.question, list);
      }
      byRole.set(role, questions);
    }
    return {
      ...tally,
      data: {
        ...tally.data,
        roles: tally.data.roles.map((row) => {
          const role = row.role;
          if (!isStakeRole(role) || !roles.has(role))
            return { ...row, weighted: false };
          const total = totals[role];
          return {
            ...row,
            weighted: true,
            // Turnout by stake (#797): raw stake behind this role's counted
            // responses at the weighting epoch, against the whole active
            // stake and how many holders have any (null where unpublished).
            stake: {
              epoch,
              responded_lovelace: String(responded.get(role) ?? 0n),
              active_lovelace: total ? String(total.lovelace) : null,
              eligible: total ? total.eligible : null,
            },
            questions: row.questions.map((question) => {
              if (!supported(question.type_tag)) return question;
              const definition = definitions.get(question.question_index);
              const answers =
                byRole.get(role)?.get(question.question_index) ?? [];
              if (
                !definition ||
                definition.type_tag !== question.type_tag ||
                answers.length !== question.answered ||
                answers.some(({ answer }) => answer.tag !== question.type_tag)
              )
                throw unavailable();
              return {
                ...question,
                weighting: {
                  measure,
                  epoch,
                  live,
                  source: sources[role],
                  ...weightedFigures(
                    question.type_tag,
                    answers,
                    definition.option_count ?? 0,
                  ),
                },
              };
            }),
          };
        }),
      },
    };
  } catch (error) {
    if (
      error instanceof GatewayGovernanceUnavailable ||
      error instanceof z.ZodError
    )
      throw unavailable();
    throw error;
  }
}
