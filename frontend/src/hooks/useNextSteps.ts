'use client';

import { useQuery } from '@tanstack/react-query';
import { roles } from '@/components/surveys/surveyPresentation';
import { accountDestinations } from '@/components/layout/header.types';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import { PATHS } from '@/constants/paths';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { drepLinkPath } from '@/lib/profileTabs';
import { DEFAULT_SURVEY_ORDER, surveyRoles } from '@/lib/surveyListParams';
import type {
  TransactionReceipt,
  TransactionSubject,
} from '@/lib/transactions/receipts';
import { getSurveys } from '@/services/requests/surveys';
import { getDrepQueue } from '@/services/requests/votingCenter';
import { useReceipts } from './useReceipts';

type StepKey =
  | 'results'
  | 'anotherPoll'
  | 'timeline'
  | 'nextVote'
  | 'tally'
  | 'drepTimeline'
  | 'ballot'
  | 'delegateTimeline'
  | 'voterPage'
  | 'openActions'
  | 'drepProfile'
  | 'votingCenter'
  | 'note'
  | 'copySurvey'
  | 'openSurvey'
  | 'linkSurvey'
  | 'chooseDrep'
  | 'cancelledSurvey'
  | 'allSurveys'
  | 'newSurvey'
  | 'action';

export type NextStep = {
  key: StepKey;
  href: string;
  /** Copies the address instead of opening it. */
  copies?: boolean;
  /** Does not depend on the transaction landing, so it shows while waiting. */
  early?: boolean;
  count?: number;
  name?: string;
};

export const surveyList = '/cardano-governance-surveys';
export const surveyPath = (tx: string, index: number) =>
  `${surveyList}/${tx}/${index}`;
const openActions = `${governanceActionPath}?status=voting`;

/** The timeline of whoever answered; some roles have no page of their own. */
function ownTimeline({
  role,
  credential,
}: Extract<TransactionSubject, { kind: 'poll' }>): NextStep[] {
  if (role === 'drep')
    return [{ key: 'timeline', href: drepLinkPath(credential), early: true }];
  if (role === 'stakeholder' || role === 'delegator')
    return [
      {
        key: 'timeline',
        href: accountDestinations.voter(credential),
        early: true,
      },
    ];
  return [];
}

function useAnotherPoll(subject: TransactionSubject | undefined) {
  const poll = subject?.kind === 'poll' ? subject : undefined;
  const role = poll?.role === 'delegator' ? 'stakeholder' : poll?.role;
  const tag = surveyRoles.find((item) => roles[item] === role);
  const answered = new Set(
    useReceipts().flatMap(({ subject: item }) =>
      item.kind === 'poll' ? [`${item.survey.tx}/${item.survey.index}`] : [],
    ),
  );
  const { data } = useQuery({
    queryKey: ['next-open-survey', tag],
    enabled: tag !== undefined,
    queryFn: async ({ signal }) => {
      const read = await getSurveys(
        {
          q: '',
          status: 'open',
          role: tag,
          linked: false,
          mine: false,
          order: DEFAULT_SURVEY_ORDER,
        },
        { signal },
      );
      return read.kind === 'ok' ? read.data.data : [];
    },
    retry: false,
    staleTime: 60_000,
  });
  return data?.find(
    (survey) =>
      survey.valid && !answered.has(`${survey.tx_hash}/${survey.survey_index}`),
  );
}

function useNextVote(subject: TransactionSubject | undefined) {
  const vote = subject?.kind === 'vote' ? subject : undefined;
  const { data } = useQuery({
    queryKey: votingCenterKey(vote?.credential ?? '', 'queue'),
    enabled: Boolean(vote),
    queryFn: ({ signal }) => getDrepQueue(signal),
    retry: false,
    staleTime: 30_000,
  });
  if (!vote || !data) return;
  const open = data.actions.filter(
    ({ action, vote: cast }) => action !== vote.action && !cast,
  );
  const id = open.length ? canonicalGovernanceActionId(open[0].action) : null;
  return id ? { id, count: open.length } : undefined;
}

/** Where to go from here. A destination with nothing behind it is left out. */
export function useNextSteps(
  receipt: TransactionReceipt | undefined,
  landed: boolean,
): NextStep[] {
  const subject = receipt?.subject;
  const anotherPoll = useAnotherPoll(subject);
  const nextVote = useNextVote(subject);
  const steps = (): NextStep[] => {
    if (!receipt || !subject) return [];
    switch (subject.kind) {
      case 'poll':
        return [
          {
            key: 'results',
            href: `${surveyPath(subject.survey.tx, subject.survey.index)}#survey-responses`,
          },
          ...(anotherPoll
            ? [
                {
                  key: 'anotherPoll' as const,
                  href: surveyPath(
                    anotherPoll.tx_hash,
                    anotherPoll.survey_index,
                  ),
                  early: true,
                },
              ]
            : []),
          ...ownTimeline(subject),
        ];
      case 'vote': {
        const id = canonicalGovernanceActionId(subject.action);
        return [
          ...(nextVote
            ? [
                {
                  key: 'nextVote' as const,
                  href: `/voting-center/actions/${nextVote.id}`,
                  count: nextVote.count,
                  early: true,
                },
              ]
            : []),
          ...(id
            ? [
                {
                  key: 'tally' as const,
                  href: `${governanceActionPath}/${id}/votes`,
                },
              ]
            : []),
          { key: 'drepTimeline', href: drepLinkPath(subject.credential) },
        ];
      }
      case 'batch':
        return [
          { key: 'ballot', href: '/voting-center/vote', early: true },
          ...(subject.role === 'drep'
            ? [
                {
                  key: 'drepTimeline' as const,
                  href: drepLinkPath(subject.credential),
                },
              ]
            : []),
        ];
      case 'delegation':
        return [
          // Nobody votes for the automatic options.
          ...(isVotingOptionView(subject.target)
            ? []
            : [
                {
                  key: 'delegateTimeline' as const,
                  href: drepLinkPath(subject.target),
                  name: subject.name,
                  early: true,
                },
              ]),
          {
            key: 'voterPage',
            href: accountDestinations.voter(subject.stakeAddress),
          },
          { key: 'openActions', href: openActions, early: true },
        ];
      case 'registration':
        return [
          { key: 'drepProfile', href: PATHS.drepProfile(subject.drepId) },
          { key: 'votingCenter', href: accountDestinations.votingCenter },
          { key: 'note', href: PATHS.newNote, early: true },
        ];
      case 'retirement':
        return [
          { key: 'drepProfile', href: PATHS.drepProfile(subject.drepId) },
          { key: 'chooseDrep', href: PATHS.drepList, early: true },
          { key: 'openActions', href: openActions, early: true },
        ];
      case 'survey': {
        const tx = receipt.transactions[0].hash;
        const href = surveyPath(tx, 0);
        return [
          { key: 'copySurvey', href, copies: true },
          { key: 'openSurvey', href },
          { key: 'linkSurvey', href: `${surveyList}/link?tx=${tx}&index=0` },
        ];
      }
      case 'cancellation':
        return [
          {
            key: 'cancelledSurvey',
            href: surveyPath(subject.survey.tx, subject.survey.index),
          },
          { key: 'allSurveys', href: surveyList, early: true },
          { key: 'newSurvey', href: `${surveyList}/new`, early: true },
        ];
      case 'profile':
        return [
          { key: 'drepProfile', href: PATHS.drepProfile(subject.drepId) },
          {
            key: 'votingCenter',
            href: accountDestinations.votingCenter,
            early: true,
          },
        ];
      case 'rationale': {
        const id = canonicalGovernanceActionId(subject.action);
        return [
          ...(id
            ? [
                {
                  key: 'action' as const,
                  href: `${governanceActionPath}/${id}`,
                },
              ]
            : []),
          { key: 'drepTimeline', href: drepLinkPath(subject.drepId) },
        ];
      }
    }
  };
  return steps().filter(({ early }) => landed || early);
}

/** Back to where it can be reviewed and signed again. */
export function retryPath({
  subject,
  transactions,
}: TransactionReceipt): string | undefined {
  switch (subject.kind) {
    case 'poll':
    case 'cancellation':
      return surveyPath(subject.survey.tx, subject.survey.index);
    case 'vote': {
      const id = canonicalGovernanceActionId(subject.action);
      return id ? `/voting-center/actions/${id}` : '/voting-center';
    }
    case 'batch':
      return '/voting-center/vote';
    case 'survey':
      return `${surveyList}/new?draft=${transactions[0].hash}`;
    default:
      // These go out through the wallet, so nothing can say they were refused.
      return undefined;
  }
}
