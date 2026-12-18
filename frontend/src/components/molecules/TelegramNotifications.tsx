'use client';

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/classes';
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
  calloutTarget,
}: {
  session: GovernanceSession;
  calloutTarget?: HTMLElement | null;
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

  async function check() {
    setError('');
    setMessage('');
    const result = await query.refetch();
    if (result.data?.connected) {
      setLink(null);
      setMessage(t('telegramConnected'));
    }
  }

  const status = query.data;
  const busy = pending || query.isFetching;
  const connected = Boolean(status?.enabled && status.connected);
  const failing = connected && (status?.failed ?? 0) > 0;
  const linking = Boolean(status?.enabled && link);

  function caption() {
    if (query.isPending) return t('telegramLoading');
    if (query.isError)
      return t(
        responseStatus(query.error) === 503 ? 'telegram' : 'telegramLoadError',
      );
    if (!status?.enabled) return t('telegram');
    if (linking) return t('telegramWaiting');
    if (failing) return t('telegramNeedsRelink');
    return t(connected ? 'telegramConnected' : 'telegramNotConnected');
  }

  function rowAction() {
    if (query.isPending) return null;
    if (!status?.enabled || query.isError)
      return (
        <Button variant="text" disabled={busy} onClick={() => void check()}>
          {t('telegramReload')}
        </Button>
      );
    if (linking) return null;
    if (failing)
      return (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void update('link')}
        >
          {t('telegramRelink')}
        </Button>
      );
    if (connected)
      return (
        <Button
          variant="text"
          disabled={busy}
          onClick={() => void update('unlink')}
        >
          {t('telegramUnlink')}
        </Button>
      );
    return (
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void update('link')}
      >
        {t('telegramLink')}
      </Button>
    );
  }

  function callout() {
    if (!status?.enabled || query.isError) return null;
    if (link)
      return (
        <div
          data-testid="telegram-link-steps"
          className="bg-status-info-bg text-status-info rounded-medium flex gap-3 p-3"
        >
          <Icon name="info" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {t(connected ? 'telegramRelinkTitle' : 'telegramLinkTitle')}
            </p>
            <ol className="type-body-small text-text-primary mt-2 list-decimal space-y-2 pl-5">
              <li>
                {t('telegramStepOpen')}
                <div className="mt-2">
                  <Button variant="secondary" href={link.url} external>
                    {t('telegramOpen')}
                  </Button>
                </div>
              </li>
              <li>{t('telegramStepStart')}</li>
            </ol>
            <p className="type-caption text-text-secondary mt-3">
              {t('telegramVerify', { seconds: link.expiresInSeconds })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void check()}
              >
                {t('telegramRefresh')}
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onClick={() => void update('link')}
              >
                {t('telegramNewLink')}
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onClick={() => setLink(null)}
              >
                {t('telegramCancel')}
              </Button>
            </div>
          </div>
        </div>
      );
    if (failing && status)
      return (
        <div
          data-testid="telegram-relink"
          className="bg-status-warning-bg text-status-warning rounded-medium flex gap-3 p-3"
        >
          <Icon name="triangle-alert" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {t('telegramFailedTitle', { count: status.failed })}
            </p>
            <p className="type-body-small text-text-primary mt-1">
              {t('telegramFailedDetail')}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void update('link')}
              >
                {t('telegramRelinkAction')}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void update('retry')}
              >
                {t('telegramRetry')}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void update('unlink')}
              >
                {t('telegramUnlink')}
              </Button>
            </div>
          </div>
        </div>
      );
    return null;
  }

  return (
    <div
      className="space-y-3"
      aria-busy={busy}
      data-telegram-state={
        failing ? 'failing' : linking ? 'linking' : connected ? 'on' : 'off'
      }
    >
      {calloutTarget ? createPortal(callout(), calloutTarget) : callout()}
      <div className="flex min-h-12 items-center gap-3">
        <span
          aria-hidden="true"
          className="rounded-small type-caption-strong flex size-8 shrink-0 items-center justify-center bg-[#229ED9] text-white"
        >
          T
        </span>
        <div className="min-w-0 flex-1">
          <h3 translate="no" className="type-body-strong truncate">
            Telegram
          </h3>
          <p
            className={cx(
              'type-caption',
              failing && !linking
                ? 'text-status-warning font-semibold'
                : 'text-text-secondary',
            )}
            role={query.isError ? 'alert' : undefined}
          >
            {caption()}
          </p>
          {status?.enabled && status.pending > 0 && (
            <p className="type-caption text-text-secondary">
              {t('telegramPending', { count: status.pending })}
            </p>
          )}
        </div>
        {rowAction()}
      </div>
      <p role="status" className="type-caption empty:hidden">
        {message}
      </p>
      {error && (
        <p role="alert" className="type-caption text-status-danger">
          {error}
        </p>
      )}
    </div>
  );
}
