'use client';

import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { StatePanel } from '@/components/ui/StatePanel';
import { Tabs } from '@/components/ui/Tabs';
import {
  getSurveyTally,
  type SurveyCount,
  type TallyQuestion,
  type TallyRole,
} from '@/services/requests/getSurveyTally';
import { Metrics, QuestionAnalytics } from './SurveyAnalytics';
import { SurveyQuestionCard } from './SurveyQuestionCard';
import { SurveyQuestionResult } from './SurveyQuestionResult';
import { SurveyCsvLinks } from './SurveyResponses';
import type { ResultDefinition } from './surveyResultFigures';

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
const weightSources = [
  'drep_voting_power',
  'pool_active_stake',
  null,
  'stakeholder_stake',
] as const;
const modes = ['credential', 'stake', 'sqrt'] as const;

export function SurveyResults(props: {
  survey: SurveyResultsDetail;
  drandRoundDate?: Date;
  rule?: (questionIndex: number) => ReactNode;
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
  questions,
}: Parameters<typeof SurveyResults>[0]) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const [count, setCount] = useState<SurveyCount>('credential');
  const [tab, setTab] = useState('all');
  const [opened, setOpened] = useState<Partial<Record<number, boolean>>>({});
  const [details, setDetails] = useState<Partial<Record<number, boolean>>>({});
  const long = survey.questions.length > 4;
  const isOpen = (index: number, position: number) =>
    opened[index] ?? (!long || position === 0);
  const blocked =
    survey.spec_version !== 5 || survey.status === 'unsupported'
      ? 'unsupported'
      : survey.status === 'cancelled' || survey.cancellation != null
        ? 'cancelled'
        : !survey.valid || survey.status === 'invalid'
          ? 'invalid'
          : null;
  const reveal = survey.reveal_status;
  const knownSealed =
    (survey.status === 'sealed' ||
      survey.submission_mode === 1 ||
      reveal != null) &&
    reveal !== 'opened';
  const requested = knownSealed ? 'credential' : count;
  const result = useQuery({
    queryKey: [
      'survey-tally',
      survey.tx_hash,
      survey.survey_index,
      requested,
      reveal,
    ],
    queryFn: ({ signal }) =>
      getSurveyTally(survey.tx_hash, survey.survey_index, requested, signal),
    enabled: !blocked,
    retry: false,
  });
  if (blocked)
    return (
      <div className="space-y-6">
        <StatePanel title={t(blocked)}>{null}</StatePanel>
        {questions}
      </div>
    );
  if (result.data?.data === null && !result.isError)
    return <StatePanel title={t('unsupported')}>{null}</StatePanel>;

  const data = !result.isError ? result.data?.data : undefined;
  const sealed = knownSealed || data?.phase === 'sealed';
  const roleName = (role: number) =>
    roles[role] ? t(`roles.${roles[role]}`) : t('unknownRole', { role });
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

  function renderRoles(selectedRole?: number) {
    const ids = selectedRole === undefined ? roleIds : [selectedRole];
    if (sealed)
      return (
        <div className="space-y-3">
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
            <ul className="space-y-1">
              {ids.map((role) => (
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
    if (!data) return null;
    const selected =
      selectedRole === undefined ? undefined : roleRows.get(selectedRole);
    const counted =
      selectedRole === undefined
        ? data.answers_counted
        : (selected?.answered ?? 0);
    const hidden = Math.max(0, data.answers_received - data.answers_counted);
    const excludedAtClose = data.exclusion_counts.role_lost_at_end_epoch ?? 0;
    return (
      <div className="space-y-4">
        <p>
          {selectedRole === undefined
            ? t('counted', { counted, hidden })
            : t('answered', { n: counted })}
        </p>
        <p>{phaseCopy}</p>
        {selectedRole === undefined &&
          data.phase === 'final' &&
          excludedAtClose > 0 && (
            <p>{t('closeExcluded', { n: excludedAtClose })}</p>
          )}
        {counted > 0 && long && (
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
        {counted === 0 ? (
          <>
            <StatePanel title={t('empty')}>{null}</StatePanel>
            {questions}
          </>
        ) : (
          ordered.map((definition, position) => {
            const groups = ids.flatMap((role) => {
              const row = roleRows.get(role);
              const question = row?.questions.find(
                (q) => q.question_index === definition.question_index,
              );
              return row && question
                ? [{ role, row, name: roleName(role), question }]
                : [];
            });
            const index = definition.question_index;
            const open = isOpen(index, position);
            return (
              <SurveyQuestionCard
                key={index}
                definition={definition}
                groups={groups}
                rule={rule?.(index)}
                open={open}
                onToggle={() =>
                  setOpened((state) => ({ ...state, [index]: !open }))
                }
              >
                {groups.map(({ role, row, name, question }) => (
                  <section
                    key={role}
                    aria-label={name}
                    className="border-border-subtle space-y-2 not-first:border-t not-first:pt-4"
                  >
                    <h4 className="type-label">{name}</h4>
                    {question.answered || question.abstain ? (
                      <WeightedQuestion
                        row={row}
                        question={question}
                        definition={definition}
                        count={count}
                      />
                    ) : (
                      <p className="text-text-secondary">{t('empty')}</p>
                    )}
                  </section>
                ))}
                {groups.some(
                  ({ question }) => question.answered || question.abstain,
                ) && (
                  <>
                    <Button
                      variant="text"
                      aria-expanded={Boolean(details[index])}
                      onClick={() =>
                        setDetails((state) => ({
                          ...state,
                          [index]: !state[index],
                        }))
                      }
                    >
                      {t(details[index] ? 'hideDetails' : 'showDetails')}
                    </Button>
                    {details[index] && (
                      <QuestionAnalytics
                        definition={definition}
                        groups={groups}
                      />
                    )}
                  </>
                )}
              </SurveyQuestionCard>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      {data && !sealed && (
        <div className="space-y-4">
          <h2 className="type-title-md">{t('analytics')}</h2>
          <Metrics
            items={[
              [t('received'), fmt.number(data.answers_received)],
              [t('included'), fmt.number(data.answers_counted)],
              [
                t('excluded'),
                fmt.number(
                  Math.max(0, data.answers_received - data.answers_counted),
                ),
              ],
            ]}
          />
        </div>
      )}
      {!sealed && (data || count !== 'credential') && (
        <RadioGroup
          horizontal
          label={t('count')}
          options={modes.map((value) => ({ value, label: t(value) }))}
          value={count}
          onValueChange={(value) => {
            if (value === 'credential' || value === 'stake' || value === 'sqrt')
              setCount(value);
          }}
        />
      )}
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
      {!data && !sealed && questions}
      {(sealed || data) && (
        <Tabs
          label={t('roleTabs')}
          value={roleIds.some((id) => String(id) === tab) ? tab : 'all'}
          onValueChange={setTab}
          tabs={[
            {
              value: 'all',
              label: t('allRoles'),
              content: renderRoles(),
            },
            ...roleIds.map((id) => {
              const row = roleRows.get(id);
              const n = sealed ? row?.sealed_answers_received : row?.answered;
              return {
                value: String(id),
                label:
                  n === undefined
                    ? roleName(id)
                    : t('roleCount', { role: roleName(id), n: fmt.number(n) }),
                content: renderRoles(id),
              };
            }),
          ]}
        />
      )}
      {data && <SurveyCsvLinks survey={survey} tally={requested} />}
    </div>
  );
}

function WeightedQuestion({
  row,
  question,
  definition,
  count,
}: {
  row: TallyRole;
  question: TallyQuestion;
  definition: ResultDefinition;
  count: SurveyCount;
}) {
  const t = useTranslations('surveyResults');
  const metadata = question.weighting;
  const weighting =
    row.weighted &&
    metadata &&
    question.type_tag !== 0 &&
    metadata.measure === count &&
    weightSources[row.role] === metadata.source
      ? metadata
      : undefined;
  return (
    <>
      {weighting && (
        <aside className="bg-surface-sunken rounded-medium space-y-1 p-3">
          <p>
            {t('weightingBanner', {
              measure: t(weighting.measure),
              epoch: weighting.epoch,
            })}{' '}
            {t(weighting.live ? 'liveSnapshot' : 'finalSnapshot')}
          </p>
          <p>
            {t('weightSource', { source: t(`sources.${weighting.source}`) })}{' '}
            {t('notWeightedRoles')}
          </p>
        </aside>
      )}
      {count !== 'credential' && !weighting && (
        <p>
          {t(
            row.role === 2 || row.role === 4
              ? 'notWeightedRoles'
              : question.type_tag === 0
                ? 'customNotWeighted'
                : 'weightingUnavailable',
          )}
        </p>
      )}
      <SurveyQuestionResult
        question={question}
        definition={definition}
        weighting={weighting}
      />
    </>
  );
}
