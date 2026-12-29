'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { SelectButton } from '@/components/ui/SelectButton';
import { isSessionRejected } from '@/hooks/notificationSession';
import { updateEmailFrequency } from '@/hooks/useChatNotifications';
import { responseStatus } from '@/services/requests/votingCenter';

/** One email per alert, or one a day. */
export function EmailFrequency({
  session,
  daily,
  onSaved,
}: {
  session: GovernanceSession;
  daily: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  const [saving, setSaving] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const locked = useRef(false);

  async function choose(next: boolean) {
    if (locked.current || next === daily) return;
    locked.current = true;
    setSaving(next);
    setError('');
    try {
      await updateEmailFrequency(next, session);
      await onSaved();
    } catch (cause) {
      setError(
        t(
          isSessionRejected(responseStatus(cause))
            ? 'sessionError'
            : 'emailUpdateError',
        ),
      );
    } finally {
      locked.current = false;
      setSaving(null);
    }
  }

  return (
    <div aria-busy={saving !== null}>
      <SelectButton
        label={t('emailFrequency')}
        options={[
          { value: 'each', label: t('emailFrequencyEach') },
          { value: 'daily', label: t('emailFrequencyDaily') },
        ]}
        value={(saving ?? daily) ? 'daily' : 'each'}
        disabled={saving !== null}
        onValueChange={(next) => void choose(next === 'daily')}
      />
      {(saving ?? daily) && (
        <p className="type-caption text-text-secondary mt-space-1">
          {t('emailFrequencyHelp')}
        </p>
      )}
      {error && (
        <p role="alert" className="type-caption text-status-danger mt-space-1">
          {error}
        </p>
      )}
    </div>
  );
}
