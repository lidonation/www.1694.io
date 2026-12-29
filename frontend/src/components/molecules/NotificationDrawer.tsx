'use client';
import { DateValue } from '@/components/formatting/Values';

import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { rememberNotificationLanguage } from '@/hooks/notificationSession';
import { useNotificationRole } from '@/hooks/useNotificationRole';
import {
  markVotingCenterNotification,
  useVotingCenterNotifications,
} from '@/hooks/useVotingCenterNotifications';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  PopoverClose,
} from '@ui-sdk/react/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { Icon } from '@/components/ui/Icon';
import { focusRing, tooltipContent } from '@/components/ui/classes';
import { Button } from '@/components/ui/Button';
import { Button as UiButton } from '@ui-sdk/react/button';
import { cx } from '@/components/ui/classes';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';
import { useNoticeText } from '@/components/notifications/noticeContent';
import {
  followedVote,
  groupInbox,
  type FollowedVote,
  type InboxEntry,
} from '@/components/notifications/inboxVotes';
import {
  updateNotificationSubscription,
  useNotificationSubscriptions,
} from '@/hooks/useNotificationSubscriptions';
import { Link as LocaleLink } from '@/navigation';
import {
  chatChannels,
  useChatNotifications,
  type ChatChannel,
} from '@/hooks/useChatNotifications';
import { useGetUserNotificationQuery } from '@/hooks/useGetUserNotificationQuery';
import {
  postMarkNotificationAsRead,
  postMarkNotificationAsUnread,
} from '@/services/requests/postNotificationRequests';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import type { Notification } from '../../../types/commonTypes';

function PlainMessage({ children }: { children?: string }) {
  return <p className="whitespace-pre-wrap">{children}</p>;
}

const NotificationMarkdown = lazy(() =>
  import('react-markdown').catch(() => ({ default: PlainMessage })),
);

function noticeLink(href: string, label: ReactNode, key: string) {
  return (
    <PopoverClose
      key={key}
      render={
        href.startsWith('/') ? (
          <LocaleLink href={href} className={focusRing} />
        ) : (
          <a href={href} className={focusRing} />
        )
      }
    >
      {label}
    </PopoverClose>
  );
}

export default function NotificationDrawer() {
  const {
    wallet: { isConnected },
    user: {
      signatureData: { currentSignatureId },
    },
  } = useWallet();
  const recipientId = isConnected ? currentSignatureId || '' : '';
  const session = useGovernanceSession(true, true);
  const [open, setOpen] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const notification = useNotificationRole(
    session.data,
    !rechecking && !session.isFetching,
  );
  const checking = rechecking || session.isFetching || notification.pending;
  const known = session.data;
  const governance = checking || session.isError ? null : notification.session;

  function recheck() {
    setRechecking(true);
    void session
      .refetch({ cancelRefetch: false })
      .finally(() => setRechecking(false));
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && known && !checking) recheck();
        setOpen(nextOpen);
      }}
    >
      <NotificationDropdown
        key={`${isConnected}:${recipientId}:${known?.role}:${known?.credential}:${known?.delegatedTo}:${notification.session?.role}`}
        recipientId={recipientId}
        signedIn={isConnected || Boolean(governance)}
        governance={governance}
        checkingSession={checking}
        sessionSettled={open && !checking}
        sessionError={session.isError}
        recheckSession={recheck}
      />
    </Popover>
  );
}

function NotificationDropdown({
  recipientId,
  signedIn,
  governance,
  checkingSession,
  sessionSettled,
  sessionError,
  recheckSession,
}: {
  recipientId: string;
  signedIn: boolean;
  governance?: GovernanceSession | null;
  checkingSession: boolean;
  sessionSettled: boolean;
  sessionError: boolean;
  recheckSession: () => void;
}) {
  const t = useTranslations('notificationMenu');
  const noticeText = useNoticeText(noticeLink);
  const { openModal } = useModals();
  const { addErrorAlert } = useGlobalNotifications();
  const [pending, setPending] = useState(false);
  const [updateError, setUpdateError] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const {
    notifications = [],
    loading,
    isError,
    refetch,
  } = useGetUserNotificationQuery({ recipientId });
  const voting = useVotingCenterNotifications(governance);
  // Keep the last good inbox on screen while a background refetch runs; only the first load waits.
  const votingItems = voting.isError ? [] : (voting.data ?? []);
  const votingIds = new Set(votingItems.map((item) => item.id));
  const items = [...(recipientId ? notifications : []), ...votingItems]
    .filter((item) => !item.isArchived)
    .sort(
      (a, b) =>
        Number(a.isRead) - Number(b.isRead) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  const waiting =
    loading ||
    (!recipientId && checkingSession) ||
    (Boolean(governance) && voting.isPending);
  const failed = isError || voting.isError || (!recipientId && sessionError);

  function refresh() {
    return Promise.all([
      ...(recipientId ? [refetch()] : []),
      ...(governance ? [voting.refetch()] : []),
    ]);
  }
  const unread = items.filter((n) => !n.isRead);
  const count = signedIn && !waiting && !failed ? unread.length : 0;
  const label = count ? t('triggerUnread', { count }) : t('title');
  const showMarkAll =
    signedIn && !waiting && !failed && items.length > 0 && unread.length > 0;

  async function mark(ids: number[], read: boolean) {
    if (pending || !signedIn || (!recipientId && !governance)) return;
    setPending(true);
    setUpdateError(false);
    try {
      const request = read
        ? postMarkNotificationAsRead
        : postMarkNotificationAsUnread;
      const results = await Promise.allSettled(
        ids.map((id) =>
          governance && votingIds.has(id)
            ? markVotingCenterNotification(id, read, governance)
            : request({ notificationId: String(id) }),
        ),
      );
      await refresh();
      if (results.some((result) => result.status === 'rejected'))
        throw new Error('Notification update failed');
    } catch {
      setUpdateError(true);
      addErrorAlert(t('updateError'));
    } finally {
      setPending(false);
    }
  }

  // Only a followed DRep's vote needs its name, so a plain inbox never reads subscriptions.
  const hasFollowedVote = items.some((item) => followedVote(item) !== null);
  const followed = useNotificationSubscriptions(
    hasFollowedVote ? governance : null,
  );
  const followedNames = new Map(
    (followed.data?.items ?? []).map((item) => [item.drep, item.name?.trim()]),
  );
  const drepLabel = (drep: string, name?: string) =>
    followedNames.get(drep) ||
    name ||
    (governance?.delegatedTo === drep && governance.drepName
      ? governance.drepName
      : shortenDRepId(drep));

  function markButton(item: Notification) {
    return (
      <UiButton
        disabled={pending}
        focusableWhenDisabled
        aria-label={t(item.isRead ? 'markUnreadItem' : 'markReadItem', {
          title: noticeText(item)?.title ?? item.title,
        })}
        title={t(item.isRead ? 'markUnread' : 'markRead')}
        onClick={() => mark([item.id], !item.isRead)}
        className={cx(
          'border-border-subtle bg-surface-raised text-text-secondary ui-hover:text-text-primary rounded-medium absolute top-2 right-2 flex size-8 cursor-pointer items-center justify-center border',
          'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100',
          focusRing,
        )}
      >
        <Icon name={item.isRead ? 'circle' : 'check'} size={16} />
      </UiButton>
    );
  }

  function when(item: Notification) {
    const date = new Date(item.createdAt);
    return (
      <p className="type-caption text-text-secondary mt-space-1">
        {!Number.isNaN(date.getTime()) && (
          <DateValue
            value={date}
            epoch={item.epoch}
            hideEpoch={votingIds.has(item.id) && (item.epoch ?? null) === null}
          />
        )}
        {!item.isRead && <span className="sr-only"> · {t('unread')}</span>}
      </p>
    );
  }

  const unreadDot = (item: Notification) =>
    !item.isRead && (
      <span
        aria-hidden="true"
        className="bg-action-primary mt-space-2 rounded-pill size-2 shrink-0"
      />
    );

  const actionLink = (action: string, title?: string) => (
    <PopoverClose
      render={
        <LocaleLink
          href={`/cardano-governance-actions/${encodeURIComponent(action)}`}
          title={action}
          className={cx(
            title ? 'font-semibold' : 'type-mono-small font-semibold',
            'underline',
            focusRing,
          )}
        />
      }
    >
      {title ?? shortAction(action)}
    </PopoverClose>
  );

  function notification(item: Notification, vote: FollowedVote | null) {
    const notice = vote ? null : noticeText(item);
    return (
      <li key={item.id} className={cx(row, !item.isRead && unreadRow)}>
        {vote ? (
          <DRepAvatar
            decorative
            size="sm"
            drepId={vote.drep}
            name={drepLabel(vote.drep, vote.name)}
          />
        ) : (
          <NoticeIcon />
        )}
        <div className="min-w-0 flex-1">
          {vote ? (
            <p className="type-body-small break-words">
              {t.rich('votedOn', {
                drep: () => (
                  <strong className="font-semibold">
                    {drepLabel(vote.drep, vote.name)}
                  </strong>
                ),
                choice: () => <VoteChip vote={vote.vote} />,
                action: () => actionLink(vote.action, vote.title),
              })}
            </p>
          ) : notice ? (
            <>
              <p className="type-body-small font-semibold break-words">
                {notice.title}
              </p>
              <div className="type-body-small text-text-secondary break-words [&_a]:underline">
                <p>{notice.body}</p>
                {notice.lines.length > 0 && (
                  <ul className="my-space-1 ps-space-5 list-disc">
                    {notice.lines.map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                )}
                {notice.open && <p>{notice.open}</p>}
              </div>
            </>
          ) : (
            <>
              <p className="type-body-small font-semibold break-words">
                {item.title}
              </p>
              <div className="type-body-small text-text-secondary break-words [&_a]:underline">
                <Suspense
                  fallback={<PlainMessage>{item.message}</PlainMessage>}
                >
                  <NotificationMarkdown>{item.message}</NotificationMarkdown>
                </Suspense>
              </div>
            </>
          )}
          {when(item)}
        </div>
        {unreadDot(item)}
        {markButton(item)}
      </li>
    );
  }

  function burst(entry: Extract<InboxEntry, { kind: 'burst' }>) {
    // Keyed by the burst, not the DRep: one DRep can have two separate bursts.
    const key = `burst:${entry.votes[0].item.id}`;
    const open = !collapsed.has(key);
    const name = drepLabel(entry.drep, entry.votes[0].vote.name);
    return (
      <li key={key}>
        <UiButton
          aria-expanded={open}
          onClick={() =>
            setCollapsed((current) => {
              const next = new Set(current);
              if (!next.delete(key)) next.add(key);
              return next;
            })
          }
          className={cx(
            row,
            unreadRow,
            'ui-hover:bg-state-hover w-full cursor-pointer text-start',
            focusRing,
          )}
        >
          <DRepAvatar decorative size="sm" drepId={entry.drep} name={name} />
          <span className="min-w-0 flex-1">
            <span className="type-body-small block break-words">
              {t.rich('votedOnMany', {
                count: entry.votes.length,
                drep: () => <strong className="font-semibold">{name}</strong>,
                strong: (chunks) => (
                  <strong className="font-semibold">{chunks}</strong>
                ),
              })}
            </span>
            <span className="mt-space-1 gap-space-2 flex flex-wrap">
              {entry.votes.map(({ item, vote }) => (
                <VoteChip key={item.id} vote={vote.vote} />
              ))}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="bg-action-primary mt-space-2 rounded-pill size-2 shrink-0"
          />
          <span
            className={cx(
              'text-text-secondary transition-transform',
              open && 'rotate-180',
            )}
          >
            <Icon name="chevron-down" size={20} />
          </span>
        </UiButton>
        {open && (
          <ul
            className={cx('border-border-subtle border-b pl-[58px]', unreadRow)}
          >
            {entry.votes.map(({ item, vote }) => (
              <li
                key={item.id}
                className={cx(row, 'py-space-2 pr-space-4 px-0 last:border-0')}
              >
                <div className="min-w-0 flex-1">
                  <p className="type-body-small break-words">
                    <VoteChip vote={vote.vote} />{' '}
                    {actionLink(vote.action, vote.title)}
                  </p>
                  {when(item)}
                </div>
                {unreadDot(item)}
                {markButton(item)}
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  }

  function caughtUp() {
    return sessionSettled && governance && !sessionError ? (
      <EmptyInbox
        session={governance}
        fallback={<CaughtUp title={t('empty')} detail={t('emptyDetail')} />}
      />
    ) : (
      <CaughtUp title={t('empty')} detail={t('emptyDetail')} />
    );
  }

  function outage() {
    return (
      <div className="px-space-4 py-space-5">
        <p role="alert" className="type-body-strong">
          {t('error')}
        </p>
        <p className="type-body text-text-secondary mt-space-2 mb-space-4">
          {t('errorDetail')}
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            if (sessionError) recheckSession();
            if (!sessionError || isError) void refresh();
          }}
        >
          {t('retry')}
        </Button>
      </div>
    );
  }

  function contents() {
    if (waiting)
      return (
        <p role="status" className="type-body px-space-4 py-space-5">
          {t('loading')}
        </p>
      );
    if (!signedIn && !failed)
      return (
        <div className="px-space-4 py-space-5">
          <p className="type-body mb-space-4">{t('signedOut')}</p>
          <PopoverClose
            render={
              <Button onClick={() => openModal(ModalType.LOGIN)}>
                {t('connect')}
              </Button>
            }
          >
            {t('connect')}
          </PopoverClose>
        </div>
      );
    if (!recipientId && !governance && !failed)
      return (
        <p role="alert" className="type-body px-space-4 py-space-5">
          {t('sessionUnavailable')}
        </p>
      );
    if (failed) return outage();
    if (items.length === 0) return caughtUp();
    // All read still lists read items, so each keeps its Mark as unread action.
    return (
      <>
        {unread.length === 0 && caughtUp()}
        <ul aria-label={t('title')}>
          {groupInbox(items).map((entry) =>
            entry.kind === 'burst'
              ? burst(entry)
              : notification(entry.item, entry.vote),
          )}
        </ul>
        {updateError && (
          <p
            role="alert"
            className="type-caption text-status-danger px-space-4 py-space-2"
          >
            {t('updateError')}
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <Tooltip type="label">
        <TooltipTrigger
          render={
            <PopoverTrigger
              className="header-icon-button relative"
              aria-label={label}
              data-testid="header-notifications-button"
            />
          }
        >
          <Icon name="bell" size={20} />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="bg-action-primary text-action-on-primary type-caption-strong px-space-1 rounded-pill absolute -top-1 -right-1 flex min-h-5 min-w-5 items-center justify-center"
            >
              {count > 99 ? '99+' : count}
            </span>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={8} className={tooltipContent}>
          {label}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={16}
        finalFocus="trigger"
        className="border-border-subtle bg-surface-raised text-text-primary rounded-large z-50 max-h-[var(--available-height,80vh)] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto border shadow-lg"
      >
        <div className="border-border-subtle py-space-2 pr-space-2 pl-space-4 flex items-center justify-between border-b">
          <PopoverTitle className="type-body-strong">{t('title')}</PopoverTitle>
          <PopoverClose
            render={
              <LocaleLink
                href="/notifications/settings"
                aria-label={t('settingsLink')}
                title={t('settings')}
                className={cx(
                  'text-text-secondary ui-hover:bg-state-hover ui-hover:text-text-primary rounded-medium flex size-9 items-center justify-center',
                  focusRing,
                )}
              />
            }
          >
            <Icon name="settings" size={20} />
          </PopoverClose>
        </div>
        {sessionSettled &&
          governance &&
          !sessionError &&
          chatChannels.map((channel) => (
            <ChatAlert key={channel} channel={channel} session={governance} />
          ))}
        {contents()}
        {sessionSettled && sessionError && !failed && outage()}
        <div className="border-border-subtle bg-surface-raised gap-space-2 p-space-2 sticky bottom-0 flex items-center justify-between border-t">
          {showMarkAll && (
            <Button
              variant="text"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={() =>
                mark(
                  unread.map((n) => n.id),
                  true,
                )
              }
            >
              {t('markAll')}
            </Button>
          )}
          <PopoverClose
            render={
              <LocaleLink
                href="/notifications/settings"
                className={`type-label text-action-primary ui-hover:bg-surface-sunken rounded-pill gap-space-1 px-space-4 ml-auto inline-flex h-10 items-center ${focusRing}`}
              />
            }
          >
            {t('settings')}
            <Icon name="chevron-right" size={16} />
          </PopoverClose>
        </div>
      </PopoverContent>
    </>
  );
}

// Enough of a transaction hash to tell actions apart in a 384px popover.
const shortAction = (id: string) =>
  id.length <= 20 ? id : `${id.slice(0, 8)}…${id.slice(-8)}`;
const row =
  'group/row border-border-subtle relative flex items-start gap-space-3 border-b px-space-4 py-space-3 last:border-0 [@media(hover:none)]:pr-space-7';
const unreadRow = 'bg-action-primary/5';
const ring = 'mb-space-1 flex size-12 items-center justify-center rounded-pill';

function NoticeIcon() {
  return (
    <span
      aria-hidden="true"
      className="bg-surface-sunken text-text-secondary rounded-pill flex size-8 shrink-0 items-center justify-center"
    >
      <Icon name="bell" size={16} />
    </span>
  );
}

function VoteChip({ vote }: { vote: FollowedVote['vote'] }) {
  const t = useTranslations('notificationMenu.vote');
  return (
    <span
      className={cx(
        'type-caption-strong rounded-pill px-space-2 py-space-1 inline-flex align-middle',
        vote === 'Yes' && 'bg-status-success-bg text-status-success',
        vote === 'No' && 'bg-status-danger-bg text-status-danger',
        vote === 'Abstain' && 'bg-surface-sunken text-text-secondary',
      )}
    >
      {t(vote)}
    </span>
  );
}

function CaughtUp({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-border-subtle gap-space-2 px-space-6 py-space-6 flex flex-col items-center border-b text-center last:border-0">
      <span
        aria-hidden="true"
        className={cx(ring, 'bg-status-success-bg text-status-success')}
      >
        <Icon name="check" size={24} />
      </span>
      <p className="type-body-strong">{title}</p>
      <p className="type-body-small text-text-secondary">{detail}</p>
      {action}
    </div>
  );
}

/** The empty inbox of a verified session: caught up, or nothing followed yet. */
function EmptyInbox({
  session,
  fallback,
}: {
  session: GovernanceSession;
  fallback: React.ReactNode;
}) {
  const t = useTranslations('notificationMenu');
  const locale = useLocale();
  const client = useQueryClient();
  const query = useNotificationSubscriptions(session);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [followed, setFollowed] = useState(false);
  if (!query.data) return fallback;
  const count = query.data.items.length;
  const drep = session.delegatedTo?.startsWith('drep1')
    ? session.delegatedTo
    : undefined;
  const name = drep ? session.drepName || shortenDRepId(drep) : '';

  async function follow() {
    if (!drep || pending) return;
    setPending(true);
    setFailed(false);
    try {
      await updateNotificationSubscription(drep, false, session, locale);
      rememberNotificationLanguage(client, session, locale);
      await query.refetch({ throwOnError: true });
      setFollowed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  const settingsLink = (label: string) => (
    <PopoverClose
      render={
        <LocaleLink
          href="/notifications/settings"
          className={cx(
            'type-label text-action-primary ui-hover:bg-surface-sunken rounded-pill px-space-4 inline-flex h-10 items-center',
            focusRing,
          )}
        />
      }
    >
      {label}
    </PopoverClose>
  );

  if (count > 0)
    return (
      <CaughtUp
        title={followed ? t('followingNow', { name }) : t('empty')}
        detail={
          followed ? t('followingNowDetail') : t('emptyFollowing', { count })
        }
        action={followed ? settingsLink(t('alsoSend')) : undefined}
      />
    );
  return (
    <div className="border-border-subtle gap-space-2 px-space-6 py-space-6 flex flex-col items-center border-b text-center last:border-0">
      <span
        aria-hidden="true"
        className={cx(ring, 'bg-surface-sunken text-text-secondary')}
      >
        <Icon name="bell" size={24} />
      </span>
      <p className="type-body-strong">{t('firstRun')}</p>
      <p className="type-body-small text-text-secondary">
        {t('firstRunDetail')}
      </p>
      {drep && (
        <div className="border-border-subtle rounded-medium mt-space-2 gap-space-3 px-space-3 py-space-3 flex w-full items-center border text-start">
          <DRepAvatar decorative size="sm" drepId={drep} name={name} />
          <div className="min-w-0 flex-1">
            <p className="type-body-small truncate font-semibold">{name}</p>
            <p className="type-caption text-text-secondary">
              {t('youDelegate')}
            </p>
          </div>
          <Button
            disabled={pending}
            aria-label={t('followDrep', { name })}
            onClick={() => void follow()}
          >
            {t('follow')}
          </Button>
        </div>
      )}
      {failed && (
        <p role="alert" className="type-caption text-status-danger">
          {t('followError')}
        </p>
      )}
      {settingsLink(t('findDrep'))}
    </div>
  );
}

function ChatAlert({
  channel,
  session,
}: {
  channel: ChatChannel;
  session: GovernanceSession;
}) {
  const t = useTranslations('notificationMenu');
  const { data } = useChatNotifications(session, channel);
  if (!data?.enabled) return null;
  // Someone whose address was disconnected would otherwise just stop hearing from us.
  const disabled = !data.connected && data.disabled;
  if (!disabled && (!data.connected || data.failed === 0)) return null;
  return (
    <PopoverClose
      render={
        <LocaleLink
          href="/notifications/settings"
          className={`bg-status-warning-bg text-text-primary border-border-subtle gap-space-3 px-space-4 py-space-3 flex border-b no-underline ${focusRing}`}
        />
      }
    >
      <span className="text-status-warning mt-0.5">
        <Icon name="triangle-alert" size={20} />
      </span>
      <span className="type-body-small">
        <span className="block">
          {disabled
            ? t('emailDisabledAlert')
            : t(`${channel}Alert`, { count: data.failed })}
        </span>
        <span className="text-status-warning font-semibold underline">
          {t('telegramAlertFix')}
        </span>
      </span>
    </PopoverClose>
  );
}
