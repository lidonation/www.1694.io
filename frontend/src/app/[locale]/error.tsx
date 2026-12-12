'use client';

import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { StatePanel } from '@/components/ui/StatePanel';
import type { RouteErrorProps } from '@/components/system/system.types';
import { headerDestinations as routes } from '@/components/layout/header.types';

export default function RouteError({ reset }: RouteErrorProps) {
  const t = useTranslations('system');
  return (
    <div className="py-space-9" data-system-page="error">
      <div className="max-w-[40rem]">
        <StatePanel
          variant="page"
          headingLevel={1}
          title={t('couldNotLoad')}
          actions={[
            { onClick: reset, children: t('tryAgain') },
            { href: routes.home, variant: 'secondary', children: t('goHome') },
          ]}
        >
          <Alert kind="warning" title={t('loadReason')}>
            {t('settingsSafe')}
          </Alert>
        </StatePanel>
      </div>
    </div>
  );
}
