'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { isLocale, locales, type Locale } from '@/constants/locales';
import {
  isSessionRejected,
  notificationLanguageKey,
} from '@/hooks/notificationSession';
import {
  notificationPreferencesKey,
  updateNotificationLanguage,
  useNotificationLanguage,
} from '@/hooks/useNotificationPreferences';
import { languageNames } from '@/hooks/useShellLanguage';
import { responseStatus } from '@/services/requests/votingCenter';

/** The language of this role's chat messages, starting from the one being browsed. */
export function NotificationLanguage({
  session,
}: {
  session: GovernanceSession;
}) {
  const t = useTranslations('notificationMenu.language');
  const shared = useTranslations('notificationMenu.preferences');
  const browsing = useLocale();
  const client = useQueryClient();
  const current = useNotificationLanguage(session);
  // The preferences read carries the language; the grid beside this reports its failure.
  const preferences = { queryKey: notificationPreferencesKey(session) };
  const loading = useIsFetching(preferences) > 0 && current === undefined;
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const fallback = isLocale(browsing) ? browsing : locales.defaultLocale;
  const value = current ?? fallback;
  // Without a saved language messages are English, so a preselected one must say so.
  const unsaved = current === null && fallback !== locales.defaultLocale;

  async function choose(next: Locale) {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setSaved('');
    setError('');
    const key = notificationLanguageKey(session);
    const previous = current;
    // A read already on its way would put the old language back.
    await client.cancelQueries(preferences);
    client.setQueryData(key, next);
    try {
      await updateNotificationLanguage(next, session);
      setSaved(t('saved', { language: languageNames[next] }));
    } catch (cause) {
      client.setQueryData(key, previous);
      setError(
        isSessionRejected(responseStatus(cause))
          ? shared('sessionError')
          : t('error'),
      );
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      className="border-border-subtle bg-surface-raised rounded-large border"
      aria-labelledby="notification-language"
    >
      <div className="border-border-subtle px-space-4 py-space-4 border-b">
        <h2 id="notification-language" className="type-title-sm">
          {t('title')}
        </h2>
      </div>
      <div className="px-space-4 py-space-4" aria-busy={saving || loading}>
        <SelectButton
          label={t('label')}
          options={locales.variants.map((locale) => ({
            value: locale,
            label: languageNames[locale],
          }))}
          value={value}
          disabled={saving || current === undefined}
          onValueChange={(next) => {
            if (isLocale(next)) void choose(next);
          }}
        />
        <p className="type-caption text-text-secondary mt-space-2">
          {t('help')}
        </p>
        {unsaved && (
          <div className="mt-space-2">
            <p className="type-body-small">{t('unsaved')}</p>
            <Button
              variant="text"
              disabled={saving}
              onClick={() => void choose(fallback)}
            >
              {t('save', { language: languageNames[fallback] })}
            </Button>
          </div>
        )}
        <p role="status" className="type-caption mt-space-2">
          {saved}
        </p>
        {error && (
          <p
            role="alert"
            className="type-caption text-status-danger mt-space-2"
          >
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
