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
} from '@/services/requests/getSurveyTally';
import { Metrics, QuestionAnalytics } from './SurveyAnalytics';
import { SurveyQuestionCard } from './SurveyQuestionCard';
import { SurveyQuestionResult } from './SurveyQuestionResult';
import { SurveyCsvLinks } from './SurveyResponses';
import {
  canWeighRole,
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
      <div className="space-y-6">
        <StatePanel title={t(blocked)}>{null}</StatePanel>
        {questions}
      </div>
    );
  if (result.data?.data === null && !result.isError)
    return (
      <div className="space-y-6">
        <StatePanel title={t('unsupported')}>{null}</StatePanel>
        {questions}
      </div>
    );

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

  function weightingBanner(ids: number[]) {
    const used = ids.flatMap((role) => {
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
      <aside className="bg-surface-sunken rounded-medium space-y-1 p-3">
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
        {weightingBanner(ids)}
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
              if (!row || !question) return [];
              const weighting = questionWeighting(row, question, count);
              return [
                {
                  role,
                  name: roleName(role),
                  question,
                  weighting,
                  unweighted: count !== 'credential' && !weighting,
                },
              ];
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
                {!groups.some(
                  ({ question }) =>
                    (question.answered || question.abstain) &&
                    tryFigures(question),
                ) && options?.(index)}
                {groups.map(
                  ({ role, name, question, weighting, unweighted }) => (
                    <section
                      key={role}
                      aria-label={name}
                      className="border-border-subtle space-y-2 not-first:border-t not-first:pt-4"
                    >
                      <h4 className="type-label">{name}</h4>
                      {question.answered || question.abstain ? (
                        <>
                          {unweighted && (
                            <p>
                              {t(
                                !canWeighRole(role)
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
                      ) : (
                        <p className="text-text-secondary">{t('empty')}</p>
                      )}
                    </section>
                  ),
                )}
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
      {!sealed && (data || chosen || result.isError) && (
        <RadioGroup
          horizontal
          label={t('count')}
          options={modes.map((value) => ({ value, label: t(value) }))}
          value={count}
          onValueChange={(value) => {
            if (value === 'credential' || value === 'stake' || value === 'sqrt')
              setChosen(value);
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
      {data && fellBack && <p>{t('stakeUnavailable')}</p>}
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
      {data && <SurveyCsvLinks survey={survey} tally={count} />}
    </div>
  );
}
