'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';

import { StatePanel } from '@/components/ui/StatePanel';
import { headerDestinations } from '@/components/layout/header.types';

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function ActionPageError({
  status,
  id,
  onRetry,
}: {
  status: 404 | 503;
  id?: string;
  onRetry?: () => void;
}) {
  const t = useTranslations('governanceActionStates');
  const missing = status === 404;
  const interactive = useSyncExternalStore(subscribe, clientReady, serverReady);
  const title = t(missing ? 'notFound' : 'unavailable');
  const backToList = t('backToList');
  return (
    <div
      className="pt-space-8 pb-space-9"
      data-action-page-error={status}
      data-action-interactive={interactive}
    >
      <StatePanel
        headingLevel={1}
        variant="page"
        title={title}
        actions={
          missing
            ? [{ href: headerDestinations.onChain, children: backToList }]
            : [
                {
                  disabled: !interactive,
                  onClick: onRetry ?? (() => window.location.reload()),
                  children: <span>{t('retry')}</span>,
                },
              ]
        }
      >
        <p>{t(missing ? 'notFoundDescription' : 'unavailableDescription')}</p>
        {missing && id !== undefined && (
          <p className="type-mono mt-space-4 wrap-anywhere" translate="no">
            {id}
          </p>
        )}
      </StatePanel>
    </div>
  );
}
