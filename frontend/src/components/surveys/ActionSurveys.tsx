'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/navigation';
import {
  getActionSurveys,
  getActionSurveySelection,
  splitActionSurveys,
} from '@/services/requests/surveyLinks';
import { roles } from './surveyPresentation';

const surveyHref = (tx: string, index: number) =>
  `/cardano-governance-surveys/${tx}/${index}`;
const reasons = [
  'malformed_link',
  'unsupported_version',
  'survey_not_found',
  'survey_invalid',
  'end_epoch_mismatch',
] as const;

export function ActionSurveys({
  action,
  voting,
  expiry,
}: {
  action: string;
  voting: boolean;
  expiry: number | null;
}) {
  const t = useTranslations('surveyLinks');
  const detail = useTranslations('surveyDetail');
  const format = useFormatter();
  const heading = useId();
  const list = useQuery({
    queryKey: ['surveys', 'action', action],
    queryFn: ({ signal }) => getActionSurveys(action, signal),
    retry: false,
  });
  const rows = list.data ?? [];
  const selection = useQuery({
    queryKey: ['surveys', 'action-selection', action],
    queryFn: ({ signal }) => getActionSurveySelection(action, signal),
    enabled:
      voting &&
      !list.isError &&
      rows.some((row) => row.linked_actions.some((link) => link.valid)),
    retry: false,
  });
  const { linked, failed } = splitActionSurveys(
    rows,
    action,
    voting && !selection.isError ? selection.data : [],
  );
  const name = (survey: {
    title?: string | null;
    tx_hash: string;
    survey_index: number;
  }) => survey.title || `${survey.tx_hash}#${survey.survey_index}`;
  return (
    <section
      aria-labelledby={heading}
      className="min-w-0 space-y-3"
      data-action-surveys
    >
      <h2 id={heading} className="type-title-md">
        {t('surveys')}
      </h2>
      {list.isError ? (
        <>
          <p role="status">{t('listUnavailable')}</p>
          <Button
            type="button"
            variant="secondary"
            disabled={list.isFetching}
            onClick={() => void list.refetch()}
          >
            {t('retry')}
          </Button>
        </>
      ) : list.isPending ? (
        <p role="status">{t('loadingSurveys')}</p>
      ) : (
        <>
          {linked.length === 0 && (
            <p className="text-text-secondary">{t('noSurveys')}</p>
          )}
          {linked.length > 0 && (
            <ul className="space-y-2">
              {linked.map(({ survey, selected }) => {
                const close =
                  survey.closes_at === null || survey.closes_at === undefined
                    ? null
                    : new Date(survey.closes_at * 1000);
                return (
                  <li
                    key={`${survey.tx_hash}#${survey.survey_index}`}
                    className="rounded-medium border-border-subtle space-y-2 border p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        className="text-text-link wrap-anywhere underline"
                        href={surveyHref(survey.tx_hash, survey.survey_index)}
                      >
                        {name(survey)}
                      </Link>
                      {selected && (
                        <Badge kind="neutral">{t('votingCenter')}</Badge>
                      )}
                    </div>
                    <ul className="text-text-secondary type-body-small flex flex-wrap gap-x-4 gap-y-1">
                      <li>
                        {survey.question_count === undefined
                          ? t('questionCountUnknown')
                          : t('questionCount', {
                              count: survey.question_count,
                            })}
                      </li>
                      <li>
                        {survey.eligible_roles?.length
                          ? format.list(
                              survey.eligible_roles.map((role) =>
                                roles[role]
                                  ? detail(`roles.${roles[role]}`)
                                  : detail('unknown'),
                              ),
                            )
                          : t('rolesUnknown')}
                      </li>
                      <li>
                        {close && !Number.isNaN(close.getTime())
                          ? t('closesDate', {
                              date: format.dateTime(close, {
                                dateStyle: 'medium',
                                timeZone: 'UTC',
                              }),
                            })
                          : survey.end_epoch === null
                            ? t('closeUnknown')
                            : t('closesEpoch', { epoch: survey.end_epoch })}
                      </li>
                    </ul>
                  </li>
                );
              })}
            </ul>
          )}
          {voting && selection.isError && (
            <p role="status" className="text-text-secondary">
              {t('selectionUnavailable')}
            </p>
          )}
          {failed.length > 0 && (
            <ul className="space-y-2">
              {failed.map(({ survey, reason }) => {
                const code =
                  reasons.find((code) => code === reason) ?? 'unknown';
                return (
                  <li
                    className="wrap-anywhere"
                    key={`${survey.tx_hash}#${survey.survey_index}`}
                  >
                    {t(`reasons.${code}`, {
                      survey: name(survey),
                      surveyEpoch: survey.end_epoch ?? detail('unknown'),
                      actionEpoch: expiry ?? detail('unknown'),
                    })}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
