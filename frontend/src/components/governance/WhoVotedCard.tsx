'use client';

import { use, useId, useState, useTransition, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { Badge } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import {
  BUDGET_VOTERS_PAGE_SIZE,
  useBudgetBallotVoters,
} from '@/hooks/useBudgetBallotVoters';
import type { BudgetBallotVoters } from '@/lib/ekklesiaResults';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';
import {
  actionVotesHref,
  type GovernanceActionVoters,
  type VoterBody,
  type WhoVotedRead,
} from '@/lib/actionVoters';
import { ActionVoterTable } from './ActionVoterTable';
import { VotingBodySwitch } from './VotingBodySwitch';
import { DRepRationaleList } from './DRepRationaleList';
import { useRememberedView } from '@/hooks/useSettings';
import { whoVotedViewSetting } from '@/lib/settings/definitions';
import { Tabs } from '@/components/ui/Tabs';

function VotersPanel({ voters }: { voters: GovernanceActionVoters }) {
  const t = useTranslations('governanceActionVoters');
  const { body, cast, rows } = voters;
  if (cast === null)
    return (
      <p className="type-body-small text-text-secondary">
        {t('committeeUnknown')}
      </p>
    );
  if (!rows.length)
    return <p className="type-body-small">{t('noBodyVotes', { body })}</p>;
  return (
    <div className="gap-space-3 flex min-w-0 flex-col">
      <p className="type-body-small text-text-secondary">{t('recentVotes')}</p>
      <ActionVoterTable body={body} rows={rows} />
    </div>
  );
}

function Unavailable({
  retrying,
  onRetry,
}: {
  retrying: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('governanceActionVoters');
  return (
    <StatePanel
      headingLevel={3}
      title={t('unavailable')}
      actions={[
        {
          children: t('retry'),
          variant: 'secondary',
          disabled: retrying,
          onClick: onRetry,
        },
      ]}
    >
      {t('unavailableHelp')}
    </StatePanel>
  );
}

function WhoVotedFrame({
  badge,
  title = 'title',
  children,
}: {
  badge?: ReactNode;
  title?: 'title' | 'titleWithRationales';
  children: ReactNode;
}) {
  const t = useTranslations('governanceActionVoters');
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <div className="gap-space-2 flex flex-wrap items-center">
        <h2 id={titleId} className="type-title-md">
          {t(title)}
        </h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

/** Who voted on one action: the latest votes cast by each voting body. */
export function WhoVotedCard({
  actionId,
  read,
}: {
  actionId: string;
  read: WhoVotedRead;
}) {
  const t = useTranslations('governanceActionVoters');
  const { refresh } = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [chosen, setChosen] = useState<VoterBody | null>(null);
  const [remembered, remember] = useRememberedView(whoVotedViewSetting);
  const [picked, setPicked] = useState<typeof remembered>();
  // Without a known voting body there is no telling whether anyone voted.
  if (read.kind === 'ok' && !read.bodies.length) return null;
  let content: ReactNode;
  if (read.kind === 'unavailable') {
    content = (
      <Unavailable
        retrying={refreshing}
        onRetry={() => startRefresh(() => refresh())}
      />
    );
  } else {
    const { bodies } = read;
    const total = bodies.reduce((sum, { cast }) => sum + (cast ?? 0), 0);
    const known = bodies.every(({ cast }) => cast !== null);
    const body =
      bodies.find((voters) => voters.body === chosen)?.body ?? bodies[0].body;
    content =
      total > 0 || !known ? (
        <>
          <VotingBodySwitch
            bodies={bodies}
            value={body}
            onValueChange={setChosen}
            renderPanel={(voters) => <VotersPanel voters={voters} />}
          />
          {total > 0 && (
            <p>
              <Link
                href={actionVotesHref(actionId, body, bodies[0].body)}
                arrow
              >
                {t('viewAll', { count: total })}
              </Link>
            </p>
          )}
        </>
      ) : (
        <div className="gap-space-1 flex flex-col">
          <p className="type-body-strong">{t('noVotes')}</p>
          <p className="type-body-small text-text-secondary">
            {t('noVotesHelp')}
          </p>
        </div>
      );
  }
  const rationales = read.kind === 'ok' ? read.rationales : null;
  if (!rationales) return <WhoVotedFrame>{content}</WhoVotedFrame>;
  // The remembered tab never opens on an empty list.
  const listed = rationales.kind === 'ok' && rationales.rows.length > 0;
  const view = picked ?? (listed ? remembered : 'votes');
  return (
    <WhoVotedFrame title="titleWithRationales">
      <Tabs
        label={t('viewLabel')}
        value={view}
        onValueChange={(next) => {
          const choice = next === 'rationales' ? 'rationales' : 'votes';
          setPicked(choice);
          remember(choice);
        }}
        tabs={[
          { value: 'votes', label: t('votesTab'), content },
          {
            value: 'rationales',
            label:
              rationales.kind === 'ok'
                ? t(
                    rationales.truncated
                      ? 'rationalesTabCountTruncated'
                      : 'rationalesTabCount',
                    { count: rationales.rows.length },
                  )
                : t('rationalesTab'),
            content: <DRepRationaleList read={rationales} />,
          },
        ]}
      />
    </WhoVotedFrame>
  );
}

const castVote = { Yes: 'yes', No: 'no', Abstain: 'abstain' } as const;

/** An Ekklesia voter in the on-chain row shape, so both share one table. */
function ekklesiaRow(
  voter: BudgetBallotVoters['items'][number],
): GovernanceActionVote {
  return {
    voterId: voter.drepId ?? voter.label,
    name: voter.name,
    ticker: null,
    isScript: null,
    // Budget ballots take one choice; the first label is that choice.
    vote: castVote[voter.votes[0]],
    votingPowerLovelace: voter.votingPower,
    powerEpoch: null,
    powerSource: null,
    epoch: null,
    date: null,
    txHash: null,
    rationale: null,
    replacedVote: null,
  };
}

/**
 * Who voted on an Ekklesia budget proposal: DReps' off-chain votes as Ekklesia
 * reports them, highest power first. There is one voting body, so no switch,
 * and the tally above stays the certified result.
 */
export function EkklesiaWhoVotedCard({ proposalId }: { proposalId: string }) {
  const t = useTranslations('governanceActionVoters');
  const [page, setPage] = useState(1);
  const read = useBudgetBallotVoters(proposalId, page);
  let content: ReactNode;
  if (read.isError && !read.data)
    content = (
      <Unavailable
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  else if (!read.data)
    content = <p className="type-body-small">{t('loading')}</p>;
  else if (!read.data.meta.totalItems)
    content = (
      <div className="gap-space-1 flex flex-col">
        <p className="type-body-strong">{t('noOffChainVotes')}</p>
        <p className="type-body-small text-text-secondary">
          {t('noOffChainVotesHelp')}
        </p>
      </div>
    );
  else
    content = (
      <div className="gap-space-3 flex min-w-0 flex-col">
        <p className="type-body-small text-text-secondary">
          {t('offChainVotes', { count: read.data.meta.totalItems })}
        </p>
        <ActionVoterTable
          body="dreps"
          rows={read.data.items.map(ekklesiaRow)}
          voted={false}
        />
        {read.data.meta.totalPages > 1 && (
          <Pagination
            label={t('pages')}
            page={page}
            pageCount={read.data.meta.totalPages}
            pageSize={BUDGET_VOTERS_PAGE_SIZE}
            onPageChange={setPage}
            disabled={read.isFetching}
            compactOnMobile
          />
        )}
      </div>
    );
  return (
    <WhoVotedFrame badge={<Badge kind="neutral">{t('offChain')}</Badge>}>
      {content}
    </WhoVotedFrame>
  );
}

/**
 * The card once its read resolves. The action page streams it under Suspense,
 * so a slow votes read never holds back the rest of the page.
 */
export function DeferredWhoVotedCard({
  actionId,
  read,
}: {
  actionId: string;
  read: Promise<WhoVotedRead>;
}) {
  return <WhoVotedCard actionId={actionId} read={use(read)} />;
}
