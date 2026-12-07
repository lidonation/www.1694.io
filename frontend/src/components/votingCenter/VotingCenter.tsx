'use client';

import { useTranslations } from 'next-intl';
import { GovernanceSignIn } from '@/app/[locale]/voting-center/signIn';
import { endGovernanceSession } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { governanceActionRef } from '@/lib/governanceActionId';
import { ActionReview } from './ActionReview';
import { DrepQueue } from './DrepQueue';
import { NotADrep } from './NotADrep';
import {
  useGovernanceSession,
  useSetGovernanceSession,
} from './useVotingCenter';

function Settling() {
  const t = useTranslations('votingCenter');
  return (
    <div className="base_container py-space-6">
      <LoadingPlaceholder label={t('loading')}>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40" />
      </LoadingPlaceholder>
    </div>
  );
}

/** The session check failed (not a refusal): offer a retry, never the sign-in. */
function SessionFailed({
  messages,
  onRetry,
}: {
  messages: 'failed' | 'review.failed';
  onRetry: () => void;
}) {
  const t = useTranslations('votingCenter');
  return (
    <div className="base_container py-space-6 flex max-w-[40rem] flex-col items-start gap-4">
      <h1 className="type-title-xl">{t('title')}</h1>
      <Alert kind="danger" title={t(`${messages}.title`)}>
        {t(`${messages}.body`)}
      </Alert>
      <Button variant="secondary" onClick={onRetry}>
        {t(`${messages}.retry`)}
      </Button>
    </div>
  );
}

/** `/[locale]/voting-center`: one address for both roles (spec 21, decision 1). */
export function VotingCenter() {
  const t = useTranslations('votingCenter');
  const session = useGovernanceSession();
  const setSession = useSetGovernanceSession();
  if (session.isPending) return <Settling />;
  if (session.isError)
    return (
      <SessionFailed messages="failed" onRetry={() => void session.refetch()} />
    );
  if (session.data?.role === 'drep')
    return (
      <DrepQueue
        session={session.data}
        onSignOut={() =>
          // A failed sign-out re-reads the session, so the page shows what the server still holds.
          void endGovernanceSession().then(
            () => setSession(null),
            () => session.refetch(),
          )
        }
      />
    );
  return (
    <>
      {session.data?.role === 'delegator' && (
        <div className="base_container pt-space-4">
          <Button variant="secondary" href="/voting-center/record">
            {t('reply.record')}
          </Button>
        </div>
      )}
      <GovernanceSignIn onSession={(next) => setSession(next ?? null)} />
    </>
  );
}

/** A DRep-only address: the API refuses any other session too. */
export function VotingCenterAction({
  id,
  rationale = false,
}: {
  id: string;
  rationale?: boolean;
}) {
  const session = useGovernanceSession();
  const actionRef = governanceActionRef(id);
  if (session.isPending) return <Settling />;
  if (session.isError)
    return (
      <SessionFailed
        messages="review.failed"
        onRetry={() => void session.refetch()}
      />
    );
  if (session.data?.role !== 'drep' || !actionRef)
    return <NotADrep signedIn={Boolean(session.data)} />;
  return (
    <ActionReview
      key={`${session.data.credential}:${actionRef}`}
      rationale={rationale}
      id={id}
      actionRef={actionRef}
      session={session.data}
    />
  );
}
