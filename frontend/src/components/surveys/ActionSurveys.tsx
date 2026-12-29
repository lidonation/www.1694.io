'use client';

import { useId } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/navigation';
import { governanceActionRef } from '@/lib/governanceActionId';
import {
  assignedSurveys,
  getActionSurveys,
  splitActionSurveys,
} from '@/services/requests/surveyLinks';
import { useActionAssignment } from './StakeholderView';
import { roles } from './surveyPresentation';
import { surveyPath } from './surveyRows';

const reasons = [
  'malformed_link',
  'unsupported_version',
  'survey_not_found',
  'survey_invalid',
  'end_epoch_mismatch',
] as const;

export function ActionSurveys({
  action,
  title,
  voting,
  expiry,
}: {
  action: string;
  title?: string | null;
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
  const assignment = useActionAssignment(action, voting);
  const assigned = voting && !assignment.isError ? assignment.data : undefined;
  // Our own poll has no on-chain link, so the survey read does not list it.
  const poll =
    assigned?.stakeholder?.source === 'platform' ? assigned.stakeholder : null;
  const { linked, failed } = splitActionSurveys(
    rows,
    action,
    assigned && assignedSurveys(assigned),
  );
  const name = (survey: {
    title?: string | null;
    tx_hash: string;
    survey_index: number;
  }) => survey.title || `${survey.tx_hash}#${survey.survey_index}`;
  return (
    <section
      aria-labelledby={heading}
      className="space-y-space-3 min-w-0"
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
          {poll && (
            <p>
              <Link
                className="text-text-link wrap-anywhere underline"
                href={surveyPath({
                  tx_hash: poll.txHash,
                  survey_index: poll.index,
                })}
              >
                {t('stakeholderPoll', {
                  action:
                    title?.trim() || governanceActionRef(action) || action,
                })}
              </Link>
            </p>
          )}
          {linked.length === 0 && !poll && (
            <p role="status" className="text-text-secondary">
              {t(assignment.isLoading ? 'loadingSurveys' : 'noSurveys')}
            </p>
          )}
          {linked.length > 0 && (
            <ul className="space-y-space-2">
              {linked.map(({ survey, selected }) => {
                const close =
                  survey.closes_at === null || survey.closes_at === undefined
                    ? null
                    : new Date(survey.closes_at * 1000);
                return (
                  <li
                    key={`${survey.tx_hash}#${survey.survey_index}`}
                    className="rounded-medium border-border-subtle space-y-space-2 p-space-3 border"
                  >
                    <div className="gap-space-2 flex flex-wrap items-center">
                      <Link
                        className="text-text-link wrap-anywhere underline"
                        href={surveyPath(survey)}
                      >
                        {name(survey)}
                      </Link>
                      {selected && (
                        <Badge kind="neutral">{t('votingCenter')}</Badge>
                      )}
                    </div>
                    <ul className="text-text-secondary type-body-small gap-x-space-4 gap-y-space-1 flex flex-wrap">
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
          {voting && linked.length > 0 && assignment.isError && (
            <p role="status" className="text-text-secondary">
              {t('selectionUnavailable')}
            </p>
          )}
          {failed.length > 0 && (
            <ul className="space-y-space-2">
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
