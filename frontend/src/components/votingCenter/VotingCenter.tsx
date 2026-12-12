'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { GovernanceSignIn } from '@/app/[locale]/voting-center/signIn';
import {
  endGovernanceSession,
  sessionMatchesAccount,
} from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/authContext';
import { AuthMethod } from '../../../types/auth';
import { RoleAccess } from './RoleAccess';
import { RoleBallot } from './RoleBallot';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { governanceActionRef } from '@/lib/governanceActionId';
import { ActionReview } from './ActionReview';
import { CommitteeActionReview } from './CommitteeActionReview';
import { DrepQueue } from './DrepQueue';
import { DelegatorTabs } from './DelegatorTabs';
import { NotADrep } from './NotADrep';
import {
  useGovernanceSession,
  useSetGovernanceSession,
} from './useVotingCenter';

/**
 * The governance session, ended as soon as a different site account is signed in,
 * so one account's verified role never carries over to the next.
 */
function useAccountBoundSession() {
  const session = useGovernanceSession();
  const setSession = useSetGovernanceSession();
  const { isAuthenticated, accountInfo } = useAuth();
  const stakeAddress = isAuthenticated
    ? accountInfo?.stakeKeyBech32
    : undefined;
  const drepId = accountInfo?.dRepInfo?.dRepIdBech32;
  const stale =
    Boolean(
      stakeAddress &&
      session.data &&
      (session.data.role === 'drep' || session.data.role === 'delegator'),
    ) && !sessionMatchesAccount(session.data!, { stakeAddress, drepId });
  const { refetch } = session;
  useEffect(() => {
    if (!stale) return;
    void endGovernanceSession().then(
      () => setSession(null),
      () => refetch(),
    );
    // setSession is recreated each render; the stale flag drives this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, refetch]);
  return { session, setSession, stale };
}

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
  const { session, setSession, stale } = useAccountBoundSession();
  const offline = useAuth().activeProvider === AuthMethod.CARDANO_SIGNER;
  const t = useTranslations('votingCenter');
  if (session.isPending || stale) return <Settling />;
  if (session.isError)
    return (
      <SessionFailed messages="failed" onRetry={() => void session.refetch()} />
    );
  const access = <RoleAccess session={session.data} onSession={setSession} />;
  if (
    session.data &&
    (session.data.role === 'spo' ||
      session.data.role === 'committee' ||
      (session.data.role === 'drep' && offline))
  )
    return (
      <>
        {access}
        <RoleBallot
          key={`${session.data.role}:${session.data.credential}`}
          session={session.data}
        />
        <div className="base_container">
          <Button
            variant="text"
            onClick={() =>
              void endGovernanceSession().then(
                () => setSession(null),
                () => session.refetch(),
              )
            }
          >
            {t('signOut')}
          </Button>
        </div>
      </>
    );
  if (session.data?.role === 'drep')
    return (
      <>
        {access}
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
      </>
    );
  return (
    <>
      {access}
      {session.data?.role === 'delegator' && (
        <div className="base_container pt-space-6">
          <DelegatorTabs />
        </div>
      )}
      <GovernanceSignIn session={session.data ?? null} onSession={setSession} />
    </>
  );
}

/** Role sessions get their ballot; a committee member also sees the read-only member roster. The rationale editor remains DRep-only. */
export function VotingCenterAction({
  id,
  rationale = false,
}: {
  id: string;
  rationale?: boolean;
}) {
  const { session, setSession, stale } = useAccountBoundSession();
  const offline = useAuth().activeProvider === AuthMethod.CARDANO_SIGNER;
  const actionRef = governanceActionRef(id);
  if (session.isPending || stale) return <Settling />;
  if (session.isError)
    return (
      <SessionFailed
        messages="review.failed"
        onRetry={() => void session.refetch()}
      />
    );
  if (
    actionRef &&
    session.data &&
    (session.data.role === 'spo' ||
      session.data.role === 'committee' ||
      (session.data.role === 'drep' && offline))
  )
    return (
      <>
        <RoleAccess session={session.data} onSession={setSession} />
        <RoleBallot
          key={`${session.data.role}:${session.data.credential}:${actionRef}`}
          session={session.data}
          actionRef={actionRef}
        />
        {session.data.role === 'committee' && !rationale && (
          <CommitteeActionReview
            id={id}
            actionRef={actionRef}
            credential={session.data.credential}
          />
        )}
      </>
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
