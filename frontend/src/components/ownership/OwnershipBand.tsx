'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { PATHS } from '@/constants/paths';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import type { ProfileOwnershipState } from '@/hooks/profileOwnership.types';

interface DRepBandProps {
  state: ProfileOwnershipState;
  address: string;
  drepId: string;
  onSignIn: () => void;
  onRetry: () => void;
  onEdit?: () => void;
  editHref?: string;
  settingsHref?: string;
  notesAvailable?: boolean;
  offerOfflineClaim?: boolean;
  hideClaim?: boolean;
}

/** Another profile family supplies its own wording and actions in the band. */
interface PresentedBandProps {
  state: ProfileOwnershipState;
  presentation: { title: ReactNode; body: ReactNode; actions?: ReactNode };
}

const bandClass =
  'border-border-subtle bg-surface-raised text-text-primary rounded-large flex min-w-0 flex-col gap-space-4 border p-space-5 wrap-anywhere';

export function OwnershipBand(props: DRepBandProps | PresentedBandProps) {
  if ('presentation' in props) {
    const { title, body, actions } = props.presentation;
    return (
      <div data-ownership-state={props.state} className={bandClass}>
        <h2 className="type-title-sm">{title}</h2>
        <div className="type-body-small text-text-secondary">{body}</div>
        {actions && <div className="gap-space-3 flex flex-wrap">{actions}</div>}
      </div>
    );
  }
  return <DRepOwnershipBand {...props} />;
}

function DRepOwnershipBand({
  state,
  address,
  onSignIn,
  onRetry,
  onEdit,
  editHref = PATHS.editDrepProfile,
  notesAvailable = true,
  settingsHref,
  offerOfflineClaim = false,
  hideClaim = false,
}: DRepBandProps) {
  const t = useTranslations('ownership');
  const owner = state === 'owner-unclaimed' || state === 'owner-claimed';
  return (
    <div data-ownership-state={state} className={bandClass}>
      {owner && (
        <div>
          <Badge kind="success">{t('yourId')}</Badge>
        </div>
      )}
      {state === 'checking' && (
        <LoadingPlaceholder label={t('checking')}>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/3" />
        </LoadingPlaceholder>
      )}
      {state === 'unavailable' && (
        <>
          <Alert kind="warning" title={t('unavailableTitle')}>
            {t('unavailableBody')}
          </Alert>
          <div>
            <Button variant="secondary" onClick={onRetry}>
              {t('retry')}
            </Button>
          </div>
        </>
      )}
      {state !== 'checking' && state !== 'unavailable' && (
        <>
          <h2 className="type-title-sm">{t(`${state}.title`)}</h2>
          <p className="type-body-small text-text-secondary">
            {t(`${state}.body`, { address })}
          </p>
          {state === 'visitor' && !hideClaim && (
            <div>
              <OnlineButton onClick={onSignIn}>{t('signIn')}</OnlineButton>
            </div>
          )}
          {state === 'owner-unclaimed' && !hideClaim && (
            <div>
              <OnlineButton onClick={onSignIn}>{t('claim')}</OnlineButton>
            </div>
          )}
          {state === 'not-owner' && offerOfflineClaim && (
            <div>
              <OnlineButton variant="secondary" onClick={onSignIn}>
                {t('proveDrepOffline')}
              </OnlineButton>
            </div>
          )}
          {owner && settingsHref && (
            <div>
              <Button variant="secondary" href={settingsHref}>
                {t('settings')}
              </Button>
            </div>
          )}
          {state === 'owner-claimed' && (
            <div className="gap-space-3 flex flex-wrap">
              <Button href={editHref} onClick={onEdit}>
                {t('edit')}
              </Button>
              {notesAvailable && (
                <Button variant="secondary" href={PATHS.newNote}>
                  {t('write')}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
