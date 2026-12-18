'use client';
import { useTranslations } from 'next-intl';
import { StatePanel } from '@/components/ui/StatePanel';
import { headerDestinations as routes } from '@/components/layout/header.types';

/** `/voters/$name` when no stake address holds the handle, or the lookup failed. */
export function VoterHandleStatus({
  handle,
  status,
}: {
  handle: string;
  status: 404 | 503;
}) {
  const t = useTranslations('voter');
  const system = useTranslations('system');
  const name = handle ? `$${handle}` : '';
  return (
    <div className="py-space-9" data-system-page="voter-handle-status">
      <div className="max-w-[40rem]">
        <p className="type-label text-text-secondary mb-space-3">
          {status === 404 ? system('error404') : t('voter')}
        </p>
        <StatePanel
          variant="page"
          headingLevel={1}
          title={t(
            status === 404 ? 'handleNotHeldTitle' : 'handleLookupFailed',
          )}
          actions={[
            status === 503
              ? {
                  onClick: () => window.location.reload(),
                  children: t('retry'),
                }
              : { href: routes.dreps, children: t('searchDReps') },
            status === 503
              ? {
                  href: routes.dreps,
                  variant: 'secondary',
                  children: t('searchDReps'),
                }
              : {
                  href: routes.home,
                  variant: 'secondary',
                  children: system('goHome'),
                },
          ]}
        >
          {status === 404 ? (
            <>
              {name && <p>{t('handleNotHeld', { handle: name })}</p>}
              <p className="mt-space-2">{t('handleRules')}</p>
            </>
          ) : (
            <p>{t('handleLookupFailedBody')}</p>
          )}
        </StatePanel>
      </div>
    </div>
  );
}
