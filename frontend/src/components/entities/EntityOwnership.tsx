'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { focusRing } from '@/components/ui/classes';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { useEntityOwnership } from '@/hooks/useEntityOwnership';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';
import type { EntityOwnership } from '@/hooks/entityOwnership.types';
import { entityPath } from '@/lib/entityRoutes';
import { useEntityDate } from './useEntityDate';

const Context = createContext<
  (EntityOwnership & { claimsEnabled: boolean }) | null
>(null);
export const useEntityAccess = () => useContext(Context);
export function EntityOwnershipProvider({
  slug,
  claimed,
  claimsEnabled = false,
  children,
}: {
  slug: string;
  claimed: boolean;
  claimsEnabled?: boolean;
  children: ReactNode;
}) {
  const access = useEntityOwnership(slug, claimed);
  return (
    <Context.Provider value={{ ...access, claimsEnabled }}>
      {children}
    </Context.Provider>
  );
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
/** A dispute about who manages the profile: the only way to have a manager removed. */
export const managersDisputePath = (slug: string) =>
  `${entityPath(slug, 'dispute')}?subject=wrong_managers`;
/** User-entered words (a name, a role, a reason) inside translated text: never machine-translated. */
export const verbatim = (chunks: ReactNode) => (
  <span className="whitespace-pre-wrap" translate="no" lang="und">
    {chunks}
  </span>
);
function DisputeLink({
  slug,
  children,
}: {
  slug: string;
  children: ReactNode;
}) {
  return (
    <LocaleLink
      href={managersDisputePath(slug)}
      className={`rounded-small underline underline-offset-4 ${focusRing}`}
    >
      {children}
    </LocaleLink>
  );
}

/** What a manager, or a manager Lido Nation removed, is told above the band (spec 18 section 7). */
function ManagerAlerts({ slug, name }: { slug: string; name: string }) {
  const access = useEntityAccess();
  const t = useTranslations('entityOwnership');
  const date = useEntityDate();
  const dispute = (chunks: ReactNode) => (
    <DisputeLink slug={slug}>{chunks}</DisputeLink>
  );
  if (access?.removed)
    return (
      <div data-entity-manager-alert="removed">
        <Alert kind="warning" title={t('removed.title')}>
          {t.rich('removed.body', {
            date: date(access.removed.at),
            reason: access.removed.reason,
            verbatim,
            dispute,
          })}
        </Alert>
      </div>
    );
  const management = access?.isManager ? access.management : undefined;
  if (!management) return null;
  const second = management.secondManager;
  return (
    <>
      {management.claimWaitingSince && (
        <div data-entity-manager-alert="asked">
          <Alert kind="warning" title={t('asked.title')}>
            {t.rich('asked.body', {
              date: date(management.claimWaitingSince),
              name,
              dispute,
            })}
          </Alert>
        </div>
      )}
      {second && (
        <div data-entity-manager-alert="second">
          <Alert kind="success" title={t('secondManager.title')}>
            {t.rich('secondManager.body', {
              manager: second.name,
              role: second.role,
              name,
              date: date(second.since),
              verbatim,
              dispute,
            })}
          </Alert>
        </div>
      )}
    </>
  );
}

export function EntityOwnershipBand({
  slug,
  name,
}: {
  slug: string;
  name: string;
}) {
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
    name,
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
        {access.claimsEnabled && (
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
  else if (state === 'not-manager')
    actions = access.claimsEnabled && (
      <Button variant="secondary" href={entityPath(slug, 'claim')}>
        {t('askToManage')}
      </Button>
    );
  else if (state === 'submitted' || state === 'in_review')
    actions = access.claimsEnabled && (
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
      <ManagerAlerts slug={slug} name={name} />
      {!hidden && (
        <OwnershipBand
          state={bandState}
          presentation={{ title, body, actions }}
        />
      )}
    </>
  );
}
