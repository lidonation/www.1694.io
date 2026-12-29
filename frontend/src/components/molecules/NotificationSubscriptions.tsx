'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/classes';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';
import { useChatChannelStatuses } from '@/hooks/useChatNotifications';
import type { GovernanceSession } from '@/auth/governanceSession';
import { ChatNotifications } from './ChatNotifications';
import { NotificationPreferenceGrid } from '@/components/notifications/NotificationPreferenceGrid';
import { NotificationLanguage } from '@/components/notifications/NotificationLanguage';
import { startRoleSignIn } from '@/components/roles/roleMenu';
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { responseStatus } from '@/services/requests/votingCenter';
import {
  isSessionRejected,
  rememberNotificationLanguage,
} from '@/hooks/notificationSession';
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

const card = 'border-border-subtle bg-surface-raised rounded-large border';
const cardHead =
  'border-border-subtle flex items-center justify-between gap-space-3 border-b px-space-4 py-space-4';

export function NotificationSubscriptions({
  session,
}: {
  session?: GovernanceSession | null;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  const s = useTranslations('notificationMenu.settingsPage');
  if (!session)
    return (
      <section className={cx(card, 'mt-space-5 px-space-4 py-space-4')}>
        <h2 className="type-body-strong">{s('verifyTitle')}</h2>
        <p className="type-body text-text-secondary mt-space-1">
          {t('verify')}
        </p>
        <div className="mt-space-3">
          <Button
            variant="secondary"
            onClick={() => startRoleSignIn('stakeholder')}
          >
            {s('verifyAction')}
          </Button>
        </div>
      </section>
    );
  return (
    <SettingsCards
      key={`${session.role}:${session.credential}`}
      session={session}
    />
  );
}

function SettingsCards({ session }: { session: GovernanceSession }) {
  const t = useTranslations('notificationMenu.subscriptions');
  const s = useTranslations('notificationMenu.settingsPage');
  const [notices, setNotices] = useState<HTMLDivElement | null>(null);
  const following = useNotificationSubscriptions(session);
  const preferences = useNotificationPreferences(session);
  const chats = useChatChannelStatuses(session);
  const needsVerification = [
    preferences.error,
    following.error,
    ...chats.map((chat) => chat.error),
  ].some((error) => isSessionRejected(responseStatus(error)));
  return (
    <>
      {needsVerification && (
        <section className={cx(card, 'mt-space-5 px-space-4 py-space-4')}>
          <p role="alert" className="type-body">
            {s('verificationRequired')}
          </p>
          <div className="mt-space-3">
            <Button
              variant="secondary"
              onClick={() => startRoleSignIn(session.role)}
            >
              {s('verifyTitle')}
            </Button>
          </div>
        </section>
      )}
      <div ref={setNotices} className="mt-space-5 max-w-[640px] empty:hidden" />
      <div className="desktop:grid-cols-[1.55fr_1fr] mt-space-5 gap-space-5 grid items-start">
        <NotificationPreferenceGrid session={session} />
        <div className="gap-space-5 grid min-w-0">
          <NotificationLanguage session={session} />
          <section className={card} aria-labelledby="notification-channels">
            <div className={cardHead}>
              <h2 id="notification-channels" className="type-title-sm">
                {s('channels')}
              </h2>
              {chats.some((chat) => chat.data) && (
                <span className="type-caption text-text-secondary">
                  {s('connected', {
                    count:
                      1 +
                      chats.filter(
                        ({ data }) => data?.enabled && data.connected,
                      ).length,
                  })}
                </span>
              )}
            </div>
            <div className="space-y-space-1 px-space-4 py-space-2">
              <div className="border-border-subtle gap-space-3 pb-space-2 flex min-h-12 items-center border-b">
                <span
                  aria-hidden="true"
                  className="rounded-small type-caption-strong bg-text-primary text-surface-raised flex size-8 shrink-0 items-center justify-center"
                >
                  1
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="type-body-strong">{s('inbox')}</h3>
                  <p className="type-caption text-text-secondary">
                    {s('alwaysOn')}
                  </p>
                </div>
              </div>
              {chats.map(({ channel }) => (
                <div
                  key={channel}
                  className="border-border-subtle pt-space-2 pb-space-2 border-b last:border-b-0"
                >
                  <ChatNotifications
                    channel={channel}
                    session={session}
                    calloutTarget={notices}
                  />
                </div>
              ))}
            </div>
          </section>
          <section className={card} aria-labelledby="notification-following">
            <div className={cardHead}>
              <h2 id="notification-following" className="type-title-sm">
                {t('title')}
              </h2>
              {following.data && (
                <span className="type-caption text-text-secondary">
                  {t('count', { count: following.data.items.length })}
                </span>
              )}
            </div>
            <div className="px-space-4 pt-space-2 pb-space-4">
              <p className="type-caption text-text-secondary mt-space-2">
                {t('detail')}
              </p>
              <SubscriptionControls session={session} />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function SubscriptionControls({ session }: { session: GovernanceSession }) {
  const locale = useLocale();
  const client = useQueryClient();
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
      await updateNotificationSubscription(value, remove, session, locale);
      saved = true;
      rememberNotificationLanguage(client, session, locale);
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
          <p className="type-body-strong mb-space-3">{t('preview')}</p>
        )}
        {query.data.items.length ? (
          <ul aria-label={t('list')}>
            {query.data.items.map((item) => (
              <li
                key={item.drep}
                className="border-border-subtle gap-space-3 py-space-2 flex min-h-12 items-center border-b last:border-0"
              >
                <DRepAvatar
                  decorative
                  size="sm"
                  drepId={item.drep}
                  name={item.name?.trim() || shortenDRepId(item.drep)}
                />
                <div className="min-w-0 flex-1">
                  {item.name?.trim() && (
                    <p
                      className="type-body-strong truncate"
                      lang="und"
                      translate="no"
                    >
                      {item.name.trim()}
                    </p>
                  )}
                  <p
                    className="type-mono-small text-text-secondary truncate"
                    title={item.drep}
                  >
                    {shortenDRepId(item.drep)}
                  </p>
                </div>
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
          <p className="type-body-small text-text-secondary py-space-3">
            {t('empty')}
          </p>
        )}
        <form
          className="mt-space-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (drep.trim()) void update(drep.trim(), false);
          }}
        >
          <Field name="drep" disabled={pending}>
            <FieldLabel className="sr-only">{t('drep')}</FieldLabel>
            <div className="gap-space-2 flex items-center">
              <Input
                value={drep}
                onValueChange={setDrep}
                required
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
                placeholder="drep1…"
                className="border-border-control bg-surface-raised text-text-primary rounded-medium type-body-small px-space-3 min-h-10 min-w-0 flex-1 border focus-visible:outline-2 focus-visible:outline-offset-2"
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={pending || !drep.trim()}
              >
                {t('subscribe')}
              </Button>
            </div>
            <FieldDescription className="type-caption text-text-secondary mt-space-2">
              {t('hint')}
            </FieldDescription>
          </Field>
        </form>
      </>
    );
  }

  return (
    <div className="mt-space-3" aria-busy={pending || query.isFetching}>
      {renderBody()}
      <p role="status" className="type-caption mt-space-2">
        {message}
      </p>
      {error && (
        <p role="alert" className="type-caption text-status-danger mt-space-2">
          {error}
        </p>
      )}
    </div>
  );
}
