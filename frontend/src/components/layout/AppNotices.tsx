'use client';

import { useContext, useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { UnsavedChangesContext } from '@/components/providers/UnsavedChangesProvider';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useOnline } from '@/hooks/useOnline';
import { activateUpdate, watchAppWorker } from '@/lib/appWorker';

/** Says when the browser is offline and when a new release is ready (#895). */
export function AppNotices() {
  const online = useOnline();
  const [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null);
  useEffect(() => watchAppWorker(setUpdate), []);
  return (
    // Always present, so screen readers announce what appears in it.
    <div role="status">
      {!online && <OfflineNotice />}
      {/* Offline, a reload would only show the offline page. */}
      {online && update && (
        <UpdateNotice registration={update} onLater={() => setUpdate(null)} />
      )}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="shell-dock-card app-notice p-space-3 md:p-space-5">
      <div className="rounded-medium pointer-events-auto max-w-100 shadow-lg">
        {children}
      </div>
    </div>
  );
}

function OfflineNotice() {
  const t = useTranslations('appNotices');
  return (
    <Card>
      <Alert kind="warning" title={t('offlineTitle')} announce={false}>
        {t('offlineBody')}
      </Alert>
    </Card>
  );
}

function UpdateNotice({
  registration,
  onLater,
}: {
  registration: ServiceWorkerRegistration;
  onLater: () => void;
}) {
  const t = useTranslations('appNotices');
  const unsaved = useContext(UnsavedChangesContext);
  const [reloading, setReloading] = useState(false);
  return (
    <Card>
      <Alert kind="info" title={t('updateTitle')} announce={false}>
        {t('updateBody')}
        <span className="mt-space-3 gap-space-2 flex flex-wrap">
          <Button
            pending={reloading || undefined}
            onClick={() =>
              unsaved?.requestReload((reload) => {
                setReloading(true);
                activateUpdate(registration, reload);
              })
            }
          >
            {t('reload')}
          </Button>
          <Button variant="text" onClick={onLater}>
            {t('later')}
          </Button>
        </span>
      </Alert>
    </Card>
  );
}
