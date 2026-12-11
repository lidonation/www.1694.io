'use client';

import { useTranslations } from 'next-intl';
import { useConnectedDRep } from '@/hooks/useConnectedDRep';
import { useStartProfileEdit } from '@/hooks/useStartProfileEdit';
import {
  accountDestinations as account,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

export function HomeDRepBand() {
  const t = useTranslations('homePanels');
  const registration = useTranslations('drepRegistration');
  const {
    connected,
    profileId,
    owner,
    isOwnershipLoading,
    isOwnershipError: isError,
    delegation,
    special,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
    dRep,
  } = useConnectedDRep();
  const startEdit = useStartProfileEdit(profileId);
  let name = dRep?.drep_name?.trim() || delegation || '';
  if (special)
    name = t(delegation === 'drep_always_abstain' ? 'abstain' : 'noConfidence');
  let status = t('statusUnknown');
  if (typeof dRep?.active === 'boolean')
    status = t(dRep.active ? 'active' : 'inactive');
  if (dRep?.retired) status = t('retired');
  let variant = 'visitor';
  let title = t('visitorTitle');
  if (connected) {
    variant = 'connected';
    title = t('connectedTitle');
  }
  if (owner) {
    variant = 'owner';
    title = t('ownerTitle');
  }
  let message = name || t('noDelegation');
  if (isCurrentDelegationLoading) message = t('loadingDelegation');
  if (isCurrentDelegationError) message = t('delegationError');
  return (
    <section
      aria-labelledby="home-drep-band"
      className="bg-surface-sunken rounded-large p-space-5 gap-space-5 flex min-w-0 flex-col md:flex-row md:items-center md:justify-between"
      data-home-band={variant}
    >
      <div className="min-w-0">
        <h2 id="home-drep-band" className="type-title-sm text-text-primary">
          {title}
        </h2>
        {owner ? (
          <div className="mt-space-3">
            <Badge
              kind={dRep?.active && !dRep?.retired ? 'success' : 'neutral'}
            >
              {status}
            </Badge>
          </div>
        ) : null}
        {!owner && connected ? (
          <>
            {delegation ? (
              <div className="mt-space-3">
                <Badge kind="success">{t('delegating')}</Badge>
              </div>
            ) : null}
            <p className="type-body text-text-secondary mt-space-2 wrap-anywhere">
              {message}
            </p>
            {isOwnershipLoading || isError ? (
              <p className="type-body-small text-text-secondary mt-space-2">
                {t(isError ? 'ownershipError' : 'checkingOwnership')}
              </p>
            ) : null}
          </>
        ) : null}
        {!connected ? (
          <p className="type-body text-text-secondary mt-space-2">
            {t('visitorBody')}
          </p>
        ) : null}
      </div>
      <div className="gap-space-3 flex shrink-0 flex-wrap">
        {!owner && (
          <Button variant="secondary" href="/dreps/register">
            {registration('title')}
          </Button>
        )}
        {owner ? (
          <>
            <Button
              variant="secondary"
              href={account.edit}
              data-profile-edit
              onClick={(event) => startEdit(event)}
            >
              {t('edit')}
            </Button>
            <Button variant="secondary" href={account.note}>
              {t('write')}
            </Button>
          </>
        ) : null}
        {!owner && connected ? (
          <>
            {delegation && !special ? (
              <Button
                variant="secondary"
                href={`${account.profile(delegation)}/timeline`}
              >
                {t('timeline')}
              </Button>
            ) : null}
            <Button variant="secondary" href={routes.dreps}>
              {t('change')}
            </Button>
          </>
        ) : null}
        {!connected ? (
          <Button variant="secondary" href={account.claim()}>
            {t('claim')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
