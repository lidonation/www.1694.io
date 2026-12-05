'use client';
import { entityClaimsEnabled } from '@/lib/entityClaimFeature';

import { createContext, useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { useEntityOwnership } from '@/hooks/useEntityOwnership';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import type { EntityOwnership } from '@/hooks/entityOwnership.types';
import { entityPath } from '@/lib/entityRoutes';
import { useEntityDate } from './useEntityDate';

const Context = createContext<EntityOwnership | null>(null);
export const useEntityAccess = () => useContext(Context);
export function EntityOwnershipProvider({
  slug,
  claimed,
  children,
}: {
  slug: string;
  claimed: boolean;
  children: ReactNode;
}) {
  const access = useEntityOwnership(slug, claimed);
  return <Context.Provider value={access}>{children}</Context.Provider>;
}
export function EntityOwnerAccess({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  return useEntityAccess()?.isManager ? children : fallback;
}
export function EntityOwnershipBand({ slug }: { slug: string }) {
  const access = useEntityAccess();
  const t = useTranslations('entityOwnership');
  const date = useEntityDate();
  if (!access) return null;
  const { state, claim, address } = access;
  const hidden = state === 'hidden';
  const title = hidden ? '' : t(`${state}.title`);
  let claimDate = claim?.decidedAt;
  if (claim?.state === 'submitted') claimDate = claim.submittedAt;
  else if (claim?.state === 'in_review') claimDate = claim.reviewStartedAt;
  const params = {
    address,
    email: claim?.email ?? '',
    date: claimDate ? date(claimDate) : '',
  };
  let body: ReactNode = hidden ? null : <p>{t(`${state}.body`, params)}</p>;
  if (state === 'checking')
    body = (
      <>
        <p>{t('checking.body')}</p>
        <Skeleton className="h-6 w-2/3" />
      </>
    );
  if (state === 'unavailable')
    body = (
      <Alert kind="warning" title={t('unavailable.warning')} announce={false}>
        {t('unavailable.body')}
      </Alert>
    );
  if (state === 'declined')
    body = (
      <>
        {body}
        <p className="whitespace-pre-wrap" translate="no" lang="und">
          {claim?.reason}
        </p>
      </>
    );
  let actions: ReactNode;
  if (access.isManager)
    actions = (
      <>
        <Button href={entityPath(slug, 'edit')}>{t('edit')}</Button>
        <Button variant="secondary" href={entityPath(slug, 'wallets')}>
          {t('linkWallet')}
        </Button>
      </>
    );
  else if (state === 'visitor' || state === 'declined')
    actions = (
      <>
        {entityClaimsEnabled && (
          <Button href={entityPath(slug, 'claim')}>
            {t(state === 'declined' ? 'newClaim' : 'claim')}
          </Button>
        )}
        {state === 'declined' && (
          <Button
            variant="secondary"
            href={`${entityPath(slug, 'dispute')}?subject=other`}
          >
            {t('anotherLook')}
          </Button>
        )}
      </>
    );
  else if (state === 'submitted' || state === 'in_review')
    actions = entityClaimsEnabled && (
      <Button variant="secondary" href={entityPath(slug, 'claim')}>
        {t('viewClaim')}
      </Button>
    );
  else if (state === 'unavailable')
    actions = (
      <Button variant="secondary" onClick={() => void access.retry()}>
        {t('retry')}
      </Button>
    );
  let bandState: ProfileOwnershipState = 'visitor';
  if (access.isManager) bandState = 'owner-claimed';
  else if (state === 'checking' || state === 'unavailable') bandState = state;
  return (
    <>
      <p
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
        data-entity-ownership-announcement
      >
        {state !== 'checking' ? title : ''}
      </p>
      {!hidden && (
        <OwnershipBand
          state={bandState}
          presentation={{ title, body, actions }}
        />
      )}
    </>
  );
}
