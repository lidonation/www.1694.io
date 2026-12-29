'use client';

import { useTranslations } from 'next-intl';
import { endGovernanceSession } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/authContext';
import { AuthMethod } from '../../../types/auth';
import { ChooseRole, RoleBar } from './RoleBar';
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
import { useAccountBoundSession } from './useVotingCenter';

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
    <div className="base_container py-space-6 gap-space-4 flex max-w-[40rem] flex-col items-start">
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
export function VotingCenter({
  onCast,
  onRead,
  readFallback,
  offlineCasting,
  castMode,
}: {
  onCast?: () => void;
  onRead?: () => void;
  readFallback?: React.ReactNode;
  offlineCasting?: boolean;
  castMode?: (usingOffline: boolean) => React.ReactNode;
} = {}) {
  const { session, setSession, stale } = useAccountBoundSession();
  const { activeProvider, accountInfo, walletApi } = useAuth();
  const roleOnlySigning =
    offlineCasting ??
    (activeProvider === AuthMethod.CARDANO_SIGNER ||
      (onRead && (!walletApi || !accountInfo?.dRepInfo?.dRepIdBech32)));
  const t = useTranslations('votingCenter');
  if (session.isPending || stale) return <Settling />;
  if (session.isError)
    return (
      <SessionFailed messages="failed" onRetry={() => void session.refetch()} />
    );
  const access = session.data ? <RoleBar session={session.data} /> : null;
  if (
    session.data &&
    (session.data.role === 'spo' ||
      session.data.role === 'committee' ||
      (session.data.role === 'drep' && roleOnlySigning && !onCast))
  )
    return (
      <>
        {access}
        <RoleBallot
          key={`${session.data.role}:${session.data.credential}`}
          onRead={onRead}
          session={session.data}
        />
        <div className="base_container gap-space-2 flex flex-wrap">
          {session.data.role === 'drep' && castMode?.(true)}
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
          onCast={onCast}
          onRead={onRead}
          readFallback={readFallback}
          castMode={castMode?.(false)}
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
      {onRead && (
        <div className="base_container py-space-3">
          <Button variant="text" onClick={onRead}>
            {t('read.view')}
          </Button>
        </div>
      )}
      {!onRead && session.data?.role === 'delegator' && (
        <div className="base_container pt-space-6">
          <DelegatorTabs />
        </div>
      )}
      <ChooseRole session={onRead ? null : session.data} />
    </>
  );
}

/** Committee sessions also get the member roster and a role-scoped rationale editor. */
export function VotingCenterAction({
  id,
  rationale = false,
}: {
  id: string;
  rationale?: boolean;
}) {
  const { session, stale } = useAccountBoundSession();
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
        <RoleBar session={session.data} />
        <RoleBallot
          key={`${session.data.role}:${session.data.credential}:${actionRef}:${rationale}`}
          session={session.data}
          actionRef={actionRef}
          rationale={rationale}
        />
        {!rationale && (
          <CommitteeActionReview
            id={id}
            actionRef={actionRef}
            credential={session.data.credential}
            role={session.data.role}
          />
        )}
      </>
    );
  if (session.data?.role !== 'drep' || !actionRef)
    return <NotADrep signedIn={Boolean(session.data)} />;
  return (
    <>
      <RoleBar session={session.data} />
      <ActionReview
        key={`${session.data.credential}:${actionRef}`}
        rationale={rationale}
        id={id}
        actionRef={actionRef}
        session={session.data}
      />
    </>
  );
}
