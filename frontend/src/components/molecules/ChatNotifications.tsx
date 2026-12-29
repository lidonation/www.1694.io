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
  BrowserPushError,
  connectBrowser,
  disconnectBrowser,
  pushSupport,
} from '@/hooks/browserPush';
import {
  chatConfig,
  isLocalizedChannel,
  useChatNotifications,
  updateChatNotifications,
  type ChatAction,
  type ChatChannel,
  type ChatLink,
  type ChatLinkRule,
} from '@/hooks/useChatNotifications';
import { ChannelSetup } from './ChannelSetup';
import { EmailAddressForm } from './EmailAddressForm';
import { EmailFrequency } from './EmailFrequency';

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
  if (config.address) {
    if (!data.address) throw new Error('Invalid chat link address');
    return { address: data.address, expiresInSeconds: data.expiresInSeconds };
  }
  if (!config.link || !data.url) throw new Error('Invalid chat link');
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
  const m = (key: string, values?: Record<string, string | number>) =>
    t(`${channel}${key}` as 'telegram', values);
  const brand = chatConfig(channel);
  const guided = Boolean(brand.guided);
  const localized = isLocalizedChannel(channel);
  const channelText = useTranslations('notificationMenu.preferences.channel');
  const locale = useLocale();
  const client = useQueryClient();
  const [link, setLink] = useState<ChatLink | null>(null);
  // A guided channel's consent happens in another tab: poll so the setup ticks off on its own.
  const query = useChatNotifications(session, channel, {
    pollUntilConnected: guided && Boolean(link),
  });
  const [setupOpen, setSetupOpen] = useState(false);
  // A channel with an address asks for it before there is a link.
  const [entering, setEntering] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);

  function errorText(cause: unknown, saved: boolean) {
    const status = responseStatus(cause);
    if (isSessionRejected(status)) return t('sessionError');
    if (status === 503) return m('');
    if (brand.address && !saved) {
      if (status === 400) return m('AddressInvalid');
      if (status === 422) return m('AddressRefused');
      if (status === 429) return m('AddressLimited');
      if (status === 502) return m('SendError');
    }
    if (cause instanceof BrowserPushError)
      return m(
        { blocked: 'Blocked', dismissed: 'Dismissed', refused: 'Refused' }[
          cause.reason
        ],
      );
    if (brand.browser && !saved) {
      if (status === 422) return m('Refused');
      if (status === 429) return m('TestWait');
      if (status === 502) return m('Unreachable');
    }
    return m(saved ? 'RefreshError' : 'UpdateError');
  }

  async function send(action: ChatAction, address?: string): Promise<string> {
    if (brand.browser && action === 'link') {
      await connectBrowser(session, query.data?.publicKey ?? '', locale);
      rememberNotificationLanguage(client, session, locale);
      setSetupOpen(true);
      return '';
    }
    if (action === 'link') {
      const { data } = await updateChatNotifications(
        channel,
        'link',
        session,
        locale,
        address,
      );
      rememberNotificationLanguage(client, session, locale);
      setLink(verifiedLink(channel, data));
      setEntering(false);
      return '';
    }
    if (action === 'unlink') {
      if (query.data?.here) await disconnectBrowser(session);
      else await updateChatNotifications(channel, 'unlink', session);
      setLink(null);
      return m('Unlinked');
    }
    const { data } = await updateChatNotifications(channel, 'retry', session);
    setLink(null);
    return m('Retried', { count: data.retried });
  }

  /** Asks for the address first when the channel needs one. */
  function connect() {
    if (!brand.address) return void update('link');
    setError('');
    setMessage('');
    setLink(null);
    setEntering(true);
  }

  async function update(action: ChatAction, address?: string) {
    if (locked.current || query.isError || !query.data?.enabled) return;
    locked.current = true;
    setPending(true);
    setError('');
    setMessage('');
    if (action === 'link') {
      setSetupOpen(false);
      if (!brand.address) setLink(null);
    }
    let saved = false;
    try {
      const notice = await send(action, address);
      saved = true;
      await query.refetch({ throwOnError: true });
      setMessage(notice);
    } catch (cause) {
      if (isSessionRejected(responseStatus(cause))) setLink(null);
      setError(errorText(cause, saved));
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
  const linked = Boolean(status?.enabled && status.connected);
  // A browser channel is connected here only when this browser is one of the linked ones.
  const connected = brand.browser ? linked && Boolean(status?.here) : linked;
  const elsewhere = status?.elsewhere ?? 0;
  const failing = linked && (status?.failed ?? 0) > 0;
  const waiting =
    guided &&
    Boolean(link) &&
    (pending || !connected || status?.consentPending);
  const linking = Boolean(status?.enabled && link && (!guided || waiting));
  const settingUp =
    guided && (entering || Boolean(link) || (setupOpen && connected));
  const disabled = !connected && status?.disabled;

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
    if (connected && status.address)
      return m('ConnectedTo', { address: status.address });
    if (status.pendingAddress)
      return m('WaitingFor', { address: status.pendingAddress });
    if (disabled)
      return m(
        disabled === 'bounced' ? 'DisabledBounced' : 'DisabledComplained',
      );
    if (elsewhere)
      return m(connected ? 'ConnectedToo' : 'Elsewhere', { count: elsewhere });
    return m(connected ? 'Connected' : 'NotConnected');
  }

  /** What to do instead in a browser that cannot receive push. */
  function unsupported() {
    if (!brand.browser || !status?.enabled || connected) return null;
    const support = pushSupport();
    if (support === 'ready') return null;
    return m(support === 'install' ? 'InstallFirst' : 'Unsupported');
  }

  /** Disconnects this browser, or every other one when this one is not connected. */
  const unlinkButton = (variant: 'text' | 'secondary') => (
    <Button
      variant={variant}
      disabled={busy}
      onClick={() => void update('unlink')}
    >
      {m(brand.browser && !connected ? 'UnlinkAll' : 'Unlink')}
    </Button>
  );

  function rowAction() {
    if (query.isPending) return null;
    if (!status?.enabled || query.isError)
      return (
        <Button variant="text" disabled={busy} onClick={() => void check()}>
          {m('Reload')}
        </Button>
      );
    if (linking || settingUp) return null;
    if (failing)
      return unsupported() ? null : (
        <Button variant="secondary" disabled={busy} onClick={connect}>
          {m('Relink')}
        </Button>
      );
    if (connected)
      return (
        <div className="gap-space-1 flex flex-wrap justify-end">
          {guided && !setupOpen && (
            <Button
              variant="text"
              disabled={busy}
              onClick={() => setSetupOpen(true)}
            >
              {m('CheckDelivery')}
            </Button>
          )}
          {unlinkButton('text')}
        </div>
      );
    const connectable = !unsupported();
    if (!connectable && !linked) return null;
    return (
      <div className="gap-space-1 flex flex-wrap justify-end">
        {connectable && (
          <Button variant="secondary" disabled={busy} onClick={connect}>
            {m('Link')}
          </Button>
        )}
        {linked && unlinkButton('text')}
      </div>
    );
  }

  function callout() {
    if (!status?.enabled || query.isError) return null;
    if (settingUp) {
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
          status={{
            ...status,
            ...links,
            connected: connected && !waiting && !entering,
          }}
          link={link}
          busy={pending}
          accountForm={
            entering && (
              <EmailAddressForm
                initial={status.pendingAddress ?? status.address ?? ''}
                busy={pending}
                error={error}
                onSubmit={(address) => void update('link', address)}
              />
            )
          }
          onNewLink={() => void update('link', link?.address)}
          onClose={() => {
            setEntering(false);
            setError('');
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
          className="bg-status-info-bg text-status-info rounded-medium gap-space-3 p-space-3 flex"
        >
          <Icon name="info" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {m(connected ? 'RelinkTitle' : 'LinkTitle')}
            </p>
            <ol className="type-body-small text-text-primary mt-space-2 space-y-space-2 pl-space-5 list-decimal">
              {link.invite && (
                <li>
                  {m('StepJoin')}
                  <div className="mt-space-2">
                    <Button variant="secondary" href={link.invite} external>
                      {m('Join')}
                    </Button>
                  </div>
                </li>
              )}
              <li>
                {m('StepOpen')}
                <div className="mt-space-2">
                  <Button variant="secondary" href={link.url} external>
                    {m('Open')}
                  </Button>
                </div>
              </li>
              <li>{m('StepStart')}</li>
            </ol>
            <p className="type-caption text-text-secondary mt-space-3">
              {m('Verify', { seconds: link.expiresInSeconds })}
            </p>
            <div className="mt-space-2 gap-space-2 flex flex-wrap">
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
          className="bg-status-warning-bg text-status-warning rounded-medium gap-space-3 p-space-3 flex"
        >
          <Icon name="triangle-alert" size={20} />
          <div className="min-w-0 flex-1">
            <p className="type-body-strong">
              {m('FailedTitle', { count: status.failed })}
            </p>
            <p className="type-body-small text-text-primary mt-space-1">
              {m('FailedDetail')}
            </p>
            <div className="mt-space-2 gap-space-2 flex flex-wrap">
              {!unsupported() && (
                <Button variant="primary" disabled={busy} onClick={connect}>
                  {m('RelinkAction')}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void update('retry')}
              >
                {m('Retry')}
              </Button>
              {unlinkButton('secondary')}
            </div>
          </div>
        </div>
      );
    return null;
  }

  return (
    <div
      className="space-y-space-3"
      aria-busy={busy}
      data-chat-state={
        failing ? 'failing' : linking ? 'linking' : connected ? 'on' : 'off'
      }
    >
      {calloutTarget ? createPortal(callout(), calloutTarget) : callout()}
      <div className="gap-space-3 flex min-h-12 flex-wrap items-center">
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
          <h3
            translate={localized ? undefined : 'no'}
            className="type-body-strong truncate"
          >
            {localized ? channelText(channel) : brand.name}
          </h3>
          <p
            className={cx(
              'type-caption wrap-anywhere',
              (failing || disabled) && !linking
                ? 'text-status-warning font-semibold'
                : 'text-text-secondary',
            )}
            role={query.isError ? 'alert' : undefined}
          >
            {caption()}
          </p>
          {unsupported() && (
            <p className="type-caption text-text-secondary">{unsupported()}</p>
          )}
          {status?.enabled && status.pending > 0 && (
            <p className="type-caption text-text-secondary">
              {m('Pending', { count: status.pending })}
            </p>
          )}
        </div>
        <div className="ml-auto">{rowAction()}</div>
      </div>
      {connected && brand.address && !settingUp && (
        <EmailFrequency
          session={session}
          daily={status?.daily ?? false}
          onSaved={() => query.refetch()}
        />
      )}
      <p role="status" className="type-caption empty:hidden">
        {message}
      </p>
      {error && !entering && (
        <p role="alert" className="type-caption text-status-danger">
          {error}
        </p>
      )}
    </div>
  );
}
