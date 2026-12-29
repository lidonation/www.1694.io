'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { usePreferences } from '@/hooks/usePreferences';
import { usePathname, useRouter } from '@/navigation';
import type { Preferences } from '@/lib/preferences/types';
import { getPreferencesSnapshot } from '@/lib/preferences/store';
import { isLocale } from '@/constants/locales';
import { statusClasses } from '@/components/ui/statusClasses';
import { PreferencesList } from './PreferencesList';
import {
  closePreferences,
  preferencesAction,
  preferencesFinalFocus,
  usePreferencesDialog,
} from './dialogState';
import type { PreferencesDialogProps } from './preferences.types';

export function PreferencesDialog({
  governanceActionsAvailable,
}: PreferencesDialogProps) {
  const t = useTranslations('preferences');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const state = usePreferencesDialog();
  const store = usePreferences();
  const p = store.preferences;
  function navigateLanguage(language: Preferences['language']) {
    if (language !== locale)
      router.replace(
        `${pathname}${window.location.search}${window.location.hash}`,
        { locale: language },
      );
  }
  function reset() {
    const previous = { ...p };
    store.reset();
    preferencesAction('reset', previous, isLocale(locale) ? locale : null);
    navigateLanguage(getPreferencesSnapshot().preferences.language);
  }
  function undo() {
    if (!state.undo) return;
    const previous = state.undo;
    store.updatePreferences(previous);
    preferencesAction('saved', null, null);
    navigateLanguage(state.undoLocale ?? previous.language);
  }
  let status: 'autosave' | 'saved' | 'resetSaved' = 'autosave';
  if (state.announcement === 'reset') status = 'resetSaved';
  else if (state.announcement) status = 'saved';
  return (
    <Modal
      size="full"
      open={state.open}
      onOpenChange={(open) => {
        if (!open) closePreferences();
      }}
      title={t('title')}
      finalFocus={preferencesFinalFocus}
      focusTitle
      actions={
        <>
          <p
            role="status"
            aria-atomic="true"
            className="type-body-small text-text-secondary min-w-0 flex-1 basis-32"
          >
            {store.status !== 'not saved' && (
              <span key={state.revision}>{t(status)}</span>
            )}
          </p>
          {state.undo && (
            <Button variant="text" onClick={undo}>
              {t('undo')}
            </Button>
          )}
          <Button variant="text" onClick={reset}>
            {t('reset')}
          </Button>
        </>
      }
    >
      <p className="type-body-small text-text-secondary pb-space-4">
        {t('privacy')}
      </p>
      <PreferencesList
        governanceActionsAvailable={governanceActionsAvailable}
        alert={
          store.status === 'not saved' && (
            <div
              role="alert"
              className={`${statusClasses.warning} rounded-medium p-space-3 border`}
            >
              <p className="type-body-strong">{t('couldNotSave')}</p>
              <p className="type-body-small">{t('storageReason')}</p>
              <Button
                variant="text"
                onClick={() => {
                  store.retry();
                  preferencesAction(
                    getPreferencesSnapshot().status === 'reset'
                      ? 'reset'
                      : 'saved',
                  );
                }}
              >
                {t('retry')}
              </Button>
            </div>
          )
        }
      />
    </Modal>
  );
}
