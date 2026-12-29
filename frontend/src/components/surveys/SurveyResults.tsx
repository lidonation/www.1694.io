'use client';

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  getSurveyTally,
  type SurveyCount,
} from '@/services/requests/getSurveyTally';
import { QuestionAnalytics } from './SurveyAnalytics';
import {
  fitsTable,
  SurveyChoiceTable,
  SurveyLead,
  type ChoiceRow,
} from './SurveyChoiceTable';
import { SurveyFold } from './SurveyFold';
import { SurveyQuestionCard } from './SurveyQuestionCard';
import { SurveyQuestionResult } from './SurveyQuestionResult';
import { SurveyCsvLicence, SurveyCsvLinks } from './SurveyResponses';
import { answersSealed, surveyCancelled } from './surveyPresentation';
import {
  canWeighRole,
  optionIds,
  questionWeighting,
  tryFigures,
  type ResultDefinition,
} from './surveyResultFigures';

export type SurveyResultsDetail = {
  tx_hash: string;
  survey_index: number;
  spec_version?: number | null;
  valid: boolean;
  end_epoch?: number | null;
  status?:
    'open' | 'closed' | 'cancelled' | 'invalid' | 'sealed' | 'unsupported';
  eligible_roles?: readonly number[] | null;
  submission_mode?: number | null;
  reveal_status?:
    | 'waiting'
    | 'opening'
    | 'opened'
    | 'drand_unavailable'
    | 'unsupported_chain'
    | null;
  cancellation?: unknown;
  questions: readonly ResultDefinition[];
};

const roles = [
  'drep',
  'pool',
  'committee',
  'stakeholder',
  'keyholder',
] as const;
const modes = ['credential', 'stake', 'sqrt'] as const;

export function SurveyResults(props: {
  survey: SurveyResultsDetail;
  drandRoundDate?: Date;
  rule?: (questionIndex: number) => ReactNode;
  // The options as asked, for a question with no figures to list them.
  options?: (questionIndex: number) => ReactNode;
  // The questions as asked, for every state that has no figures to show.
  questions?: ReactNode;
}) {
  return (
    <ResultsRead
      key={`${props.survey.tx_hash}:${props.survey.survey_index}`}
      {...props}
    />
  );
}

function ResultsRead({
  survey,
  drandRoundDate,
  rule,
  options,
  questions,
}: Parameters<typeof SurveyResults>[0]) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const [chosen, setChosen] = useState<SurveyCount>();
  const [opened, setOpened] = useState<Partial<Record<number, boolean>>>({});
  const [details, setDetails] = useState<Partial<Record<number, boolean>>>({});
  const long = survey.questions.length > 4;
  const single = survey.questions.length === 1;
  const isOpen = (index: number, position: number) =>
    opened[index] ?? (!long || position === 0);
  const blocked =
    survey.spec_version !== 5 || survey.status === 'unsupported'
      ? 'unsupported'
      : surveyCancelled(survey)
        ? 'cancelled'
        : !survey.valid || survey.status === 'invalid'
          ? 'invalid'
          : null;
  const reveal = survey.reveal_status;
  const knownSealed = answersSealed(survey);
  // Stake is the first view, wherever a role that may answer can be weighed.
  const first = survey.eligible_roles?.some(canWeighRole)
    ? 'stake'
    : 'credential';
  const requested = knownSealed ? 'credential' : (chosen ?? first);
  const tallyQuery = (measure: SurveyCount) => ({
    queryKey: [
      'survey-tally',
      survey.tx_hash,
      survey.survey_index,
      measure,
      reveal,
    ],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      getSurveyTally(survey.tx_hash, survey.survey_index, measure, signal),
    retry: false,
  });
  const preferred = useQuery({ ...tallyQuery(requested), enabled: !blocked });
  // Nobody asked for stake, so when it cannot be read, or read again after an
  // answer, show the plain count instead of an error. Choosing By stake still
  // reports the failure.
  const fellBack =
    !chosen &&
    requested !== 'credential' &&
    (preferred.isError || (!preferred.data && preferred.errorUpdateCount > 0));
  const plain = useQuery({
    ...tallyQuery('credential'),
    enabled: !blocked && fellBack,
  });
  const result = fellBack ? plain : preferred;
  const count = fellBack ? 'credential' : requested;
  if (blocked)
    return (
      <div className="space-y-space-5">
        <StatePanel title={t(blocked)}>{null}</StatePanel>
        {questions}
      </div>
    );
  if (result.data?.data === null && !result.isError)
    return (
      <div className="space-y-space-5">
        <StatePanel title={t('unsupported')}>{null}</StatePanel>
        {questions}
      </div>
    );

  const data = !result.isError ? result.data?.data : undefined;
  const sealed = knownSealed || data?.phase === 'sealed';
  const roleName = (role: number) =>
    roles[role] ? t(`roles.${roles[role]}`) : t('unknownRole', { role });
  const inlineName = (role: number) =>
    roles[role] ? t(`rolesInline.${roles[role]}`) : roleName(role);
  const roleRows = new Map(data?.roles.map((row) => [row.role, row]));
  const eligible = survey.eligible_roles ?? [...roleRows.keys()];
  const roleIds = [...new Set(eligible)];
  const phaseCopy =
    data?.phase === 'final'
      ? survey.end_epoch == null
        ? t('finalWithoutEpoch')
        : t('final', { epoch: survey.end_epoch })
      : survey.status === 'closed' ||
          (survey.end_epoch != null &&
            result.data &&
            result.data.epoch > survey.end_epoch)
        ? t('notFinal')
        : t('provisional');
  const ordered = [
    ...new Map(survey.questions.map((q) => [q.question_index, q])).values(),
  ].sort((a, b) => a.question_index - b.question_index);
  const allOpen = ordered.every((q, i) => isOpen(q.question_index, i));

  function weightingBanner() {
    const used = roleIds.flatMap((role) => {
      const row = roleRows.get(role);
      if (!row) return [];
      for (const question of row.questions) {
        const weighting = questionWeighting(row, question, count);
        if (weighting) return [weighting];
      }
      return [];
    });
    if (!used.length) return null;
    const [{ measure, epoch, live }] = used;
    return (
      <aside className="type-body-small text-text-secondary space-y-space-1">
        <p>
          {t('weightingBanner', { measure: t(measure), epoch })}{' '}
          {t(live ? 'liveSnapshot' : 'finalSnapshot')}
        </p>
        <p>
          {t('weightSource', {
            source: fmt.list(
              used.map(({ source }) => t(`sources.${source}`)),
              { type: 'conjunction' },
            ),
          })}{' '}
          {t('notWeightedRoles')}
        </p>
      </aside>
    );
  }

  function sealedResults() {
    return (
      <div className="space-y-space-3">
        <StatePanel
          title={t(
            reveal === 'opening'
              ? 'opening'
              : reveal === 'drand_unavailable'
                ? 'drandUnavailable'
                : reveal === 'unsupported_chain'
                  ? 'unsupportedChain'
                  : 'waiting',
          )}
        >
          {reveal === 'opening' &&
          drandRoundDate &&
          Number.isFinite(drandRoundDate.getTime())
            ? t('openingDate', {
                date: fmt.dateTime(drandRoundDate, {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                }),
              })
            : t('sealedDetails')}
        </StatePanel>
        {data && (
          <ul className="space-y-space-1">
            {roleIds.map((role) => (
              <li key={role}>
                {roleName(role)} ·{' '}
                {t('sealedCount', {
                  n: roleRows.get(role)?.sealed_answers_received ?? 0,
                })}
              </li>
            ))}
          </ul>
        )}
        {questions}
      </div>
    );
  }

  function questionCard(definition: ResultDefinition, position: number) {
    const groups = roleIds.flatMap((role) => {
      const row = roleRows.get(role);
      const question = row?.questions.find(
        (q) => q.question_index === definition.question_index,
      );
      if (!row || !question || !(question.answered || question.abstain))
        return [];
      const weighting = questionWeighting(row, question, count);
      const unweighted = count !== 'credential' && !weighting;
      return [
        {
          role,
          name: roleName(role),
          question,
          weighting,
          unweighted,
          note: unweighted
            ? t(
                !canWeighRole(role)
                  ? 'notWeightedRoles'
                  : question.type_tag === 0
                    ? 'customNotWeighted'
                    : 'weightingUnavailable',
              )
            : undefined,
        },
      ];
    });
    const waiting = roleIds.filter(
      (role) => !groups.some((group) => group.role === role),
    );
    const choices = groups.flatMap((group): ChoiceRow[] => {
      const figures = tryFigures(group.question);
      // Shares of a whole need exactly one choice per answer.
      return figures?.tag === 1 &&
        Object.values(figures.option_counts).reduce((a, b) => a + b, 0) ===
          group.question.answered
        ? [
            {
              ...group,
              inline: inlineName(group.role),
              answered: group.question.answered,
              skipped: group.question.abstain,
              counts: figures.option_counts,
            },
          ]
        : [];
    });
    const ids = optionIds(
      definition,
      Object.assign({}, ...choices.map((row) => row.counts)),
    );
    // A role whose figures cannot be read keeps its own section, which says so.
    const oneChoice = choices.length > 0 && choices.length === groups.length;
    const table =
      oneChoice &&
      fitsTable(
        ids.map((id) => definition.options?.[id] || t('option', { n: id + 1 })),
      );
    // One line per reason, not one per row. A role that is never weighted is
    // named under the weighting source whenever that is shown.
    const weighted = groups.some(({ weighting }) => weighting);
    const notes = new Map<string, string[]>();
    for (const { role, name, note } of groups)
      if (note && !(weighted && !canWeighRole(role)))
        notes.set(note, [...(notes.get(note) ?? []), name]);
    const index = definition.question_index;
    const open = isOpen(index, position);
    // The only question is an h2, one of several an h3.
    const RoleHeading = single ? 'h3' : 'h4';
    return (
      <SurveyQuestionCard
        key={index}
        definition={definition}
        groups={groups}
        single={single}
        rule={single && table ? undefined : rule?.(index)}
        lead={
          oneChoice ? (
            <SurveyLead rows={choices} ids={ids} definition={definition} />
          ) : single && !groups.length ? (
            t('empty')
          ) : undefined
        }
        open={open}
        onToggle={() => setOpened((state) => ({ ...state, [index]: !open }))}
      >
        {!groups.some(({ question }) => tryFigures(question)) &&
          options?.(index)}
        {table ? (
          <>
            <SurveyChoiceTable
              rows={choices}
              ids={ids}
              definition={definition}
            />
            {[...notes].map(([note, names]) => (
              <p key={note} className="type-body-small text-text-secondary">
                {names.length === groups.length
                  ? note
                  : t('findingByRole', {
                      role: fmt.list(names, { type: 'conjunction' }),
                      text: note,
                    })}
              </p>
            ))}
          </>
        ) : (
          groups.map(({ role, name, question, weighting, note }) => (
            <section
              key={role}
              aria-label={name}
              className="border-border-subtle space-y-space-2 not-first:pt-space-4 not-first:border-t"
            >
              <RoleHeading className="type-label">{name}</RoleHeading>
              {note && <p>{note}</p>}
              <SurveyQuestionResult
                question={question}
                definition={definition}
                weighting={weighting}
                optionHeading={single ? 'h4' : 'h5'}
              />
            </section>
          ))
        )}
        {waiting.length > 0 && !(single && !groups.length) && (
          <p className="type-body-small text-text-secondary">
            {t('emptyRoles', {
              roles: fmt.list(waiting.map(inlineName), {
                type: 'conjunction',
              }),
            })}
          </p>
        )}
        {groups.length > 0 && !table && (
          <>
            <Button
              variant="text"
              aria-expanded={Boolean(details[index])}
              onClick={() =>
                setDetails((state) => ({ ...state, [index]: !state[index] }))
              }
            >
              {t(details[index] ? 'hideDetails' : 'showDetails')}
            </Button>
            {details[index] && (
              <QuestionAnalytics definition={definition} groups={groups} />
            )}
          </>
        )}
      </SurveyQuestionCard>
    );
  }

  const excludedAtClose = data?.exclusion_counts.role_lost_at_end_epoch ?? 0;
  return (
    <div className="space-y-space-4 min-w-0">
      {result.isError && (
        <StatePanel
          title={t('gatewayUnavailable')}
          actions={[
            { children: t('retry'), onClick: () => void result.refetch() },
          ]}
        >
          {null}
        </StatePanel>
      )}
      {result.isPending && !sealed && <p role="status">{t('loading')}</p>}
      {sealed ? (
        sealedResults()
      ) : !data ? (
        questions
      ) : (
        <>
          {data.answers_counted > 0 && long && (
            <Button
              variant="text"
              onClick={() =>
                setOpened(
                  Object.fromEntries(
                    ordered.map((q) => [q.question_index, !allOpen]),
                  ),
                )
              }
            >
              {t(allOpen ? 'foldAll' : 'unfoldAll')}
            </Button>
          )}
          {data.answers_counted > 0 || single ? (
            ordered.map(questionCard)
          ) : (
            <>
              <StatePanel title={t('empty')}>{null}</StatePanel>
              {questions}
            </>
          )}
          <p className="type-body-small text-text-secondary">{phaseCopy}</p>
          {weightingBanner()}
          {fellBack && (
            <p className="type-body-small text-text-secondary">
              {t('stakeUnavailable')}
            </p>
          )}
        </>
      )}
      {!sealed && (data || chosen || result.isError) && (
        <SurveyFold title={t('howCounted')} note={t(count)}>
          {data && (
            <>
              <p>
                {t('counted', {
                  counted: data.answers_counted,
                  hidden: Math.max(
                    0,
                    data.answers_received - data.answers_counted,
                  ),
                })}
              </p>
              {data.phase === 'final' && excludedAtClose > 0 && (
                <p>{t('closeExcluded', { n: excludedAtClose })}</p>
              )}
            </>
          )}
          <RadioGroup
            horizontal
            label={t('count')}
            options={modes.map((value) => ({ value, label: t(value) }))}
            value={count}
            onValueChange={(value) => {
              if (
                value === 'credential' ||
                value === 'stake' ||
                value === 'sqrt'
              )
                setChosen(value);
            }}
          />
          {data && (
            <>
              <SurveyCsvLinks survey={survey} tally={count} />
              <SurveyCsvLicence />
            </>
          )}
        </SurveyFold>
      )}
    </div>
  );
}
