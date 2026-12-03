'use client';

import { useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { StatePanel } from '@/components/ui/StatePanel';
import { headerDestinations } from '@/components/layout/header.types';
import { locales } from '@/constants/locales';
import { useActionPageStatesCopy } from './useActionPageStatesCopy';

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
  const { t, lang } = useActionPageStatesCopy();
  const routes = useTranslations('governanceActionRoutes');
  const locale = useLocale();
  const missing = status === 404;
  const interactive = useSyncExternalStore(subscribe, clientReady, serverReady);
  // Translated catalogs already carry the heading and list link; keep those
  // and mark only the English-only sentence and retry until #425.
  const catalogued = lang === 'en' && locale !== locales.defaultLocale;
  const title = catalogued
    ? routes(missing ? 'notFound' : 'unavailable')
    : t(missing ? 'notFound' : 'unavailable');
  const backToList = catalogued ? routes('backToList') : t('backToList');
  const english = catalogued ? 'en' : undefined;
  return (
    <div
      lang={catalogued ? undefined : lang}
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
                  children: <span lang={english}>{t('retry')}</span>,
                },
              ]
        }
      >
        <p lang={english}>
          {t(missing ? 'notFoundDescription' : 'unavailableDescription')}
        </p>
        {missing && id !== undefined && (
          <p className="type-mono mt-space-4 wrap-anywhere" translate="no">
            {id}
          </p>
        )}
      </StatePanel>
    </div>
  );
}
