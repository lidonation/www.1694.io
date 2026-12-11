'use client';

import { use, useId, useState, useTransition, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  actionVotesHref,
  type GovernanceActionVoters,
  type VoterBody,
  type WhoVotedRead,
} from '@/lib/actionVoters';
import { ActionVoterTable } from './ActionVoterTable';
import { VotingBodySwitch } from './VotingBodySwitch';

function VotersPanel({ voters }: { voters: GovernanceActionVoters }) {
  const t = useTranslations('governanceActionVoters');
  const { body, cast, rows } = voters;
  if (cast === null)
    return (
      <p className="type-body-small text-text-secondary">
        {t('committeeUnknown')}
      </p>
    );
  return (
    <div className="gap-space-3 flex min-w-0 flex-col">
      <p className="type-body-small text-text-secondary">
        {t(body === 'committee' ? 'everyMember' : 'largest')}
      </p>
      {rows.length ? (
        <ActionVoterTable body={body} rows={rows} />
      ) : (
        <p className="type-body-small">{t('noBodyVotes', { body })}</p>
      )}
    </div>
  );
}

/** Who voted on one action: the largest voters of each voting body. */
export function WhoVotedCard({
  actionId,
  read,
}: {
  actionId: string;
  read: WhoVotedRead;
}) {
  const t = useTranslations('governanceActionVoters');
  const titleId = useId();
  const { refresh } = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [chosen, setChosen] = useState<VoterBody | null>(null);
  // Without a known voting body there is no telling whether anyone voted.
  if (read.kind === 'ok' && !read.bodies.length) return null;
  let content: ReactNode;
  if (read.kind === 'unavailable') {
    content = (
      <StatePanel
        headingLevel={3}
        title={t('unavailable')}
        actions={[
          {
            children: t('retry'),
            variant: 'secondary',
            disabled: refreshing,
            onClick: () => startRefresh(() => refresh()),
          },
        ]}
      >
        {t('unavailableHelp')}
      </StatePanel>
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
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id={titleId} className="type-title-md">
        {t('title')}
      </h2>
      {content}
    </section>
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
