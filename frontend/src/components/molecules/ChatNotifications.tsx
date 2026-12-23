'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { rememberNotificationLanguage } from '@/hooks/notificationSession';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/classes';
import { responseStatus } from '@/services/requests/votingCenter';
import { isSessionRejected } from '@/hooks/notificationSession';
import {
  chatConfig,
  useChatNotifications,
  updateChatNotifications,
  type ChatAction,
  type ChatChannel,
  type ChatLink,
  type ChatLinkRule,
} from '@/hooks/useChatNotifications';
import { ChannelSetup } from './ChannelSetup';

function httpsOn(value: string, rule: ChatLinkRule) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    !rule.hosts.includes(url.hostname) ||
    (rule.path && url.pathname !== rule.path)
  )
    throw new Error('Invalid chat link');
  return url.href;
}

function serverLinks(
  channel: ChatChannel,
  data: Pick<ChatLink, 'invite' | 'install'>,
) {
  const servers = chatConfig(channel).servers;
  return {
    invite:
      servers && data.invite ? httpsOn(data.invite, servers.invite) : null,
    install:
      servers && data.install ? httpsOn(data.install, servers.install) : null,
  };
}

function linkCode({ code, number }: ChatLink) {
  if (
    !code ||
    !number ||
    // The backend issues Crockford base32 codes: no I, L, O or U.
    !/^(?:[0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/.test(code) ||
    !/^\+[1-9]\d{6,14}$/.test(number)
  )
    throw new Error('Invalid chat link code');
  return { code, number };
}

function verifiedLink(channel: ChatChannel, data: ChatLink): ChatLink {
  const config = chatConfig(channel);
  return {
    url: httpsOn(data.url, config.link),
    expiresInSeconds: data.expiresInSeconds,
    ...(config.servers && serverLinks(channel, data)),
    ...(config.code && linkCode(data)),
  };
}

export function ChatNotifications({
  channel,
  session,
  calloutTarget,
}: {
  channel: ChatChannel;
  session: GovernanceSession;
  calloutTarget?: HTMLElement | null;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  // Every channel has its own `<channel><Key>` variant of each message, same arguments.
  const m = (key: string, values?: Record<string, number>) =>
    t(`${channel}${key}` as 'telegram', values);
  const brand = chatConfig(channel);
  const guided = Boolean(brand.guided);
  const locale = useLocale();
  const client = useQueryClient();
  const [link, setLink] = useState<ChatLink | null>(null);
  // A guided channel's consent happens in another tab: poll so the setup ticks off on its own.
  const query = useChatNotifications(session, channel, {
    pollUntilConnected: guided && Boolean(link),
  });
  const [setupOpen, setSetupOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);

  function errorText(status: number | undefined, saved: boolean) {
    if (isSessionRejected(status)) return t('sessionError');
    if (status === 503) return m('');
    return m(saved ? 'RefreshError' : 'UpdateError');
  }

  async function send(action: ChatAction): Promise<string> {
    if (action === 'link') {
      const { data } = await updateChatNotifications(
        channel,
        'link',
        session,
        locale,
      );
      rememberNotificationLanguage(client, session, locale);
      setLink(verifiedLink(channel, data));
      return '';
    }
    if (action === 'unlink') {
      await updateChatNotifications(channel, 'unlink', session);
      setLink(null);
      return m('Unlinked');
    }
    const { data } = await updateChatNotifications(channel, 'retry', session);
    setLink(null);
    return m('Retried', { count: data.retried });
  }

  async function update(action: ChatAction) {
    if (locked.current || query.isError || !query.data?.enabled) return;
    locked.current = true;
    setPending(true);
    setError('');
    setMessage('');
    if (action === 'link') {
      setSetupOpen(false);
      setLink(null);
    }
    let saved = false;
    try {
      const notice = await send(action);
      saved = true;
      await query.refetch({ throwOnError: true });
      setMessage(notice);
    } catch (cause) {
      const status = responseStatus(cause);
      if (isSessionRejected(status)) setLink(null);
      setError(errorText(status, saved));
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  async function check() {
    setError('');
    setMessage('');
    const result = await query.refetch();
    if (
      !result.isError &&
      result.data?.connected &&
      !result.data.consentPending
    ) {
      setLink(null);
      setMessage(m('Connected'));
    }
  }

  const status = query.data;
  const busy = pending || query.isFetching;
  const connected = Boolean(status?.enabled && status.connected);
  const failing = connected && (status?.failed ?? 0) > 0;
  const waiting =
    guided &&
    Boolean(link) &&
    (pending || !connected || status?.consentPending);
  const linking = Boolean(status?.enabled && link && (!guided || waiting));

  useEffect(() => {
    if (!waiting || !link) return;
    const timer = setTimeout(() => setLink(null), link.expiresInSeconds * 1000);
    return () => clearTimeout(timer);
  }, [link, waiting]);

  function caption() {
    if (query.isPending) return m('Loading');
    if (query.isError)
      return m(responseStatus(query.error) === 503 ? '' : 'LoadError');
    if (!status?.enabled) return m('');
    if (linking) return m('Waiting');
    if (failing) return m('NeedsRelink');
    return m(connected ? 'Connected' : 'NotConnected');
  }

  function rowAction() {
    if (query.isPending) return null;
    if (!status?.enabled || query.isError)
      return (
        <Button variant="text" disabled={busy} onClick={() => void check()}>
          {m('Reload')}
        </Button>
      );
    if (linking || (guided && (link || (setupOpen && connected)))) return null;
    if (failing)
      return (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void update('link')}
        >
          {m('Relink')}
        </Button>
      );
    if (connected)
      return (
        <div className="flex flex-wrap justify-end gap-1">
          {guided && !setupOpen && (
            <Button
              variant="text"
              disabled={busy}
              onClick={() => setSetupOpen(true)}
            >
              {m('CheckDelivery')}
            </Button>
          )}
          <Button
            variant="text"
            disabled={busy}
            onClick={() => void update('unlink')}
          >
            {m('Unlink')}
          </Button>
        </div>
      );
    return (
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void update('link')}
      >
        {m('Link')}
      </Button>
    );
  }

  function callout() {
    if (!status?.enabled || query.isError) return null;
    if (guided && (link || (setupOpen && connected))) {
      let links;
      try {
        links = serverLinks(channel, status);
      } catch {
        links = { invite: null, install: null };
      }
      return (
        <ChannelSetup
          channel={channel}
          session={session}
          status={{ ...status, ...links, connected: connected && !waiting }}
          link={link}
          busy={pending}
          onNewLink={() => void update('link')}
          onClose={() => {
            setLink(null);
            setSetupOpen(false);
            void query.refetch();
          }}
        />
      );
    }
    if (link)
      return (
        <div
          data-testid={`${channel}-link-steps`}
          className="bg-status-info-bg text-status-info rounded-medium flex gap-3 p-3"
        >
          <Icon name="info" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {m(connected ? 'RelinkTitle' : 'LinkTitle')}
            </p>
            <ol className="type-body-small text-text-primary mt-2 list-decimal space-y-2 pl-5">
              {link.invite && (
                <li>
                  {m('StepJoin')}
                  <div className="mt-2">
                    <Button variant="secondary" href={link.invite} external>
                      {m('Join')}
                    </Button>
                  </div>
                </li>
              )}
              <li>
                {m('StepOpen')}
                <div className="mt-2">
                  <Button variant="secondary" href={link.url} external>
                    {m('Open')}
                  </Button>
                </div>
              </li>
              <li>{m('StepStart')}</li>
            </ol>
            <p className="type-caption text-text-secondary mt-3">
              {m('Verify', { seconds: link.expiresInSeconds })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void check()}
              >
                {m('Refresh')}
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onClick={() => void update('link')}
              >
                {m('NewLink')}
              </Button>
              <Button
                variant="text"
                disabled={busy}
                onClick={() => setLink(null)}
              >
                {m('Cancel')}
              </Button>
            </div>
          </div>
        </div>
      );
    if (failing && status)
      return (
        <div
          data-testid={`${channel}-relink`}
          className="bg-status-warning-bg text-status-warning rounded-medium flex gap-3 p-3"
        >
          <Icon name="triangle-alert" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {m('FailedTitle', { count: status.failed })}
            </p>
            <p className="type-body-small text-text-primary mt-1">
              {m('FailedDetail')}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void update('link')}
              >
                {m('RelinkAction')}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void update('retry')}
              >
                {m('Retry')}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void update('unlink')}
              >
                {m('Unlink')}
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
      data-chat-state={
        failing ? 'failing' : linking ? 'linking' : connected ? 'on' : 'off'
      }
    >
      {calloutTarget ? createPortal(callout(), calloutTarget) : callout()}
      <div className="flex min-h-12 flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className={cx(
            'rounded-small type-caption-strong flex size-8 shrink-0 items-center justify-center text-white',
            brand.tile,
          )}
        >
          {brand.letter}
        </span>
        <div className="min-w-32 flex-1">
          <h3 translate="no" className="type-body-strong truncate">
            {brand.name}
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
              {m('Pending', { count: status.pending })}
            </p>
          )}
        </div>
        <div className="ml-auto">{rowAction()}</div>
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
