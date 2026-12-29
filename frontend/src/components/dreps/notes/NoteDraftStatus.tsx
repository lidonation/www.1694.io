'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { useTimeOfDayFormatter } from '@/components/formatting/Values';
import { usePreferences } from '@/hooks/usePreferences';
import { dateValue } from '@/lib/valueFormatters';
import type { NoteDraftState } from '@/lib/noteDraft.types';

export function NoteDraftStatus({
  restoredAt,
  state,
  edit = false,
  onDiscard,
}: {
  restoredAt: number | null;
  state: NoteDraftState;
  edit?: boolean;
  onDiscard: () => Promise<boolean | void>;
}) {
  const t = useTranslations('noteDraft');
  const locale = useLocale();
  const { preferences } = usePreferences();
  const now = useNow({
    updateInterval: preferences.dates === 'relative' ? 60000 : undefined,
  });
  const formatTime = useTimeOfDayFormatter();
  const [discarding, setDiscarding] = useState(false);
  const [discardFailed, setDiscardFailed] = useState(false);
  return (
    <div className="type-body-small text-text-secondary space-y-space-3">
      {restoredAt && (
        <div className="space-y-space-2">
          <p role="status">
            {t.rich(edit ? 'editRestored' : 'restored', {
              date: () => (
                <time dateTime={new Date(restoredAt).toISOString()}>
                  {dateValue(
                    restoredAt,
                    locale,
                    preferences.dates,
                    now.getTime(),
                  )}
                  {' · '}
                  {formatTime(restoredAt)}
                </time>
              ),
            })}
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={discarding}
            onClick={async () => {
              setDiscarding(true);
              try {
                setDiscardFailed((await onDiscard()) === false);
              } catch {
                setDiscardFailed(true);
              } finally {
                setDiscarding(false);
              }
            }}
          >
            {t('discard')}
          </Button>
        </div>
      )}
      <p>{t(edit ? 'editDraft' : 'draft')}</p>
      {discardFailed && <p role="alert">{t('discardFailed')}</p>}
      {state === 'failed' && <p role="alert">{t('storageFailed')}</p>}
    </div>
  );
}
