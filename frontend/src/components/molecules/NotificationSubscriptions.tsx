'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Button } from '@/components/ui/Button';
import type { GovernanceSession } from '@/auth/governanceSession';
import { TelegramNotifications } from './TelegramNotifications';
import { responseStatus } from '@/services/requests/votingCenter';
import { isSessionRejected } from '@/hooks/notificationSession';
import {
  useNotificationSubscriptions,
  updateNotificationSubscription,
} from '@/hooks/useNotificationSubscriptions';

function subscriptionErrorKey(status: number | undefined, saved: boolean) {
  if (saved) return 'refreshError';
  if (isSessionRejected(status)) return 'sessionError';
  if (status === 400) return 'invalid';
  if (status === 422) return 'limit';
  return 'updateError';
}

export function NotificationSubscriptions({
  session,
}: {
  session?: GovernanceSession | null;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  return (
    <section className="border-border-subtle border-t px-4 py-4">
      <h2 className="type-body-strong">{t('title')}</h2>
      <p className="type-caption text-text-secondary mt-2">{t('detail')}</p>
      {session ? (
        <div key={`${session.role}:${session.credential}`}>
          <SubscriptionControls session={session} />
          <TelegramNotifications session={session} />
        </div>
      ) : (
        <p className="type-body mt-3">{t('verify')}</p>
      )}
    </section>
  );
}

function SubscriptionControls({ session }: { session: GovernanceSession }) {
  const t = useTranslations('notificationMenu.subscriptions');
  const query = useNotificationSubscriptions(session);
  const [drep, setDrep] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);

  async function update(value: string, remove: boolean) {
    if (locked.current || query.isError || query.isPending) return;
    locked.current = true;
    setPending(true);
    setError('');
    setMessage('');
    let saved = false;
    try {
      await updateNotificationSubscription(value, remove, session);
      saved = true;
      await query.refetch({ throwOnError: true });
      if (!remove) setDrep('');
      setMessage(t(remove ? 'removed' : 'saved'));
    } catch (cause) {
      setError(t(subscriptionErrorKey(responseStatus(cause), saved)));
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  function renderBody() {
    if (query.isPending) return <p className="type-body">{t('loading')}</p>;
    if (query.isError)
      return (
        <div>
          <p role="alert" className="type-body">
            {t('loadError')}
          </p>
          <Button
            variant="text"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('retry')}
          </Button>
        </div>
      );
    return (
      <>
        {!query.data.enabled && (
          <p className="type-body-strong mb-3">{t('preview')}</p>
        )}
        {query.data.items.length ? (
          <ul aria-label={t('list')} className="space-y-3">
            {query.data.items.map((item) => (
              <li key={item.drep}>
                <p className="type-caption break-all">{item.drep}</p>
                <Button
                  variant="text"
                  disabled={pending}
                  aria-label={t('removeLabel', { drep: item.drep })}
                  onClick={() => void update(item.drep, true)}
                >
                  {t('remove')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="type-body">{t('empty')}</p>
        )}
        <form
          className="mt-3 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (drep.trim()) void update(drep.trim(), false);
          }}
        >
          <Field name="drep" disabled={pending}>
            <FieldLabel className="type-body-strong">{t('drep')}</FieldLabel>
            <FieldDescription className="type-caption text-text-secondary">
              {t('hint')}
            </FieldDescription>
            <Input
              value={drep}
              onValueChange={setDrep}
              required
              maxLength={128}
              autoComplete="off"
              spellCheck={false}
              className="border-border-control bg-surface-raised text-text-primary rounded-small mt-2 min-h-11 w-full border px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
            />
          </Field>
          <Button
            type="submit"
            variant="secondary"
            disabled={pending || !drep.trim()}
          >
            {t('subscribe')}
          </Button>
        </form>
      </>
    );
  }

  return (
    <div className="mt-3" aria-busy={pending || query.isFetching}>
      {renderBody()}
      <p role="status" className="type-caption mt-2">
        {message}
      </p>
      {error && (
        <p role="alert" className="type-caption text-status-danger mt-2">
          {error}
        </p>
      )}
    </div>
  );
}
