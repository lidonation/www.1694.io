'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { responseStatus } from '@/services/requests/votingCenter';
import { isSessionRejected } from '@/hooks/notificationSession';
import {
  useTelegramNotifications,
  updateTelegramNotifications,
  type TelegramAction,
  type TelegramLink,
} from '@/hooks/useTelegramNotifications';

function verifiedTelegramLink(data: TelegramLink): TelegramLink {
  const url = new URL(data.url);
  if (url.protocol !== 'https:' || url.hostname !== 't.me')
    throw new Error('Invalid Telegram link');
  return { url: url.href, expiresInSeconds: data.expiresInSeconds };
}

function telegramErrorKey(status: number | undefined, saved: boolean) {
  if (isSessionRejected(status)) return 'sessionError';
  if (status === 503) return 'telegram';
  return saved ? 'telegramRefreshError' : 'telegramUpdateError';
}

export function TelegramNotifications({
  session,
}: {
  session: GovernanceSession;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  const query = useTelegramNotifications(session);
  const [link, setLink] = useState<TelegramLink | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);

  async function send(action: TelegramAction): Promise<string> {
    if (action === 'link') {
      const { data } = await updateTelegramNotifications('link', session);
      setLink(verifiedTelegramLink(data));
      return '';
    }
    if (action === 'unlink') {
      await updateTelegramNotifications('unlink', session);
      setLink(null);
      return t('telegramUnlinked');
    }
    const { data } = await updateTelegramNotifications('retry', session);
    setLink(null);
    return t('telegramRetried', { count: data.retried });
  }

  async function update(action: TelegramAction) {
    if (locked.current || query.isError || !query.data?.enabled) return;
    locked.current = true;
    setPending(true);
    setError('');
    setMessage('');
    if (action === 'link') setLink(null);
    let saved = false;
    try {
      const notice = await send(action);
      saved = true;
      await query.refetch({ throwOnError: true });
      setMessage(notice);
    } catch (cause) {
      const status = responseStatus(cause);
      if (isSessionRejected(status)) setLink(null);
      setError(t(telegramErrorKey(status, saved)));
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  function renderState() {
    if (query.isPending)
      return <p className="type-caption mt-2">{t('telegramLoading')}</p>;
    if (query.isError)
      return (
        <p role="alert" className="type-caption mt-2">
          {t(
            responseStatus(query.error) === 503
              ? 'telegram'
              : 'telegramLoadError',
          )}
        </p>
      );
    if (!query.data.enabled)
      return <p className="type-caption mt-2">{t('telegram')}</p>;
    const busy = pending || query.isFetching;
    return (
      <>
        <p className="type-caption mt-2">
          {t(
            query.data.connected ? 'telegramConnected' : 'telegramNotConnected',
          )}
        </p>
        <p className="type-caption mt-2">
          {t('telegramDeliveryStatus', {
            pending: query.data.pending,
            failed: query.data.failed,
          })}
        </p>
        {!query.data.connected && link && (
          <div className="mt-2 space-y-2">
            <p className="type-caption">
              {t('telegramVerify', { seconds: link.expiresInSeconds })}
            </p>
            <Button variant="secondary" href={link.url} external>
              {t('telegramOpen')}
            </Button>
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {query.data.connected ? (
            <Button
              variant="text"
              disabled={busy}
              onClick={() => void update('unlink')}
            >
              {t('telegramUnlink')}
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void update('link')}
            >
              {t('telegramLink')}
            </Button>
          )}
          {query.data.connected && query.data.failed > 0 && (
            <Button
              variant="text"
              disabled={busy}
              onClick={() => void update('retry')}
            >
              {t('telegramRetry')}
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <div
      className="border-border-subtle mt-4 border-t pt-4"
      aria-busy={pending || query.isFetching}
    >
      <h3 className="type-body-strong">{t('telegramTitle')}</h3>
      {renderState()}
      <Button
        variant="text"
        disabled={pending || query.isFetching}
        onClick={() => {
          setError('');
          setMessage('');
          void query.refetch();
        }}
      >
        {t('telegramRefresh')}
      </Button>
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
