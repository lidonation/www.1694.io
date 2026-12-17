'use client';
import { DateValue } from '@/components/formatting/Values';
import { NotificationSubscriptions } from './NotificationSubscriptions';

import { lazy, Suspense, useState } from 'react';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import {
  markVotingCenterNotification,
  useVotingCenterNotifications,
} from '@/hooks/useVotingCenterNotifications';
import type { GovernanceSession } from '@/auth/governanceSession';
import { useTranslations } from 'next-intl';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  PopoverClose,
} from '@ui-sdk/react/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { Icon } from '@/components/ui/Icon';
import { tooltipContent } from '@/components/ui/classes';
import { Button } from '@/components/ui/Button';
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

export default function NotificationDrawer() {
  const {
    wallet: { isConnected },
    user: {
      signatureData: { currentSignatureId },
    },
  } = useWallet();
  const recipientId = isConnected ? currentSignatureId || '' : '';
  const { data: session, isError } = useGovernanceSession();
  const governance = isError ? null : session;
  return (
    <NotificationDropdown
      key={`${isConnected}:${recipientId}:${governance?.role}:${governance?.credential}:${governance?.delegatedTo}`}
      recipientId={recipientId}
      signedIn={isConnected || Boolean(governance)}
      governance={governance}
    />
  );
}

function NotificationDropdown({
  recipientId,
  signedIn,
  governance,
}: {
  recipientId: string;
  signedIn: boolean;
  governance?: GovernanceSession | null;
}) {
  const t = useTranslations('notificationMenu');
  const { openModal } = useModals();
  const { addErrorAlert } = useGlobalNotifications();
  const [pending, setPending] = useState(false);
  const [updateError, setUpdateError] = useState(false);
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
  const waiting = loading || (Boolean(governance) && voting.isPending);
  const failed = isError || voting.isError;

  function refresh() {
    return Promise.all([
      ...(recipientId ? [refetch()] : []),
      ...(governance ? [voting.refetch()] : []),
    ]);
  }
  const unread = items.filter((n) => !n.isRead);
  const count = signedIn && !waiting && !failed ? unread.length : 0;
  const label = count ? t('triggerUnread', { count }) : t('title');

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
          votingIds.has(id)
            ? markVotingCenterNotification(id, read)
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

  function notification(item: Notification) {
    const date = new Date(item.createdAt);
    return (
      <li
        key={item.id}
        className="border-border-subtle border-b px-4 py-3 last:border-0"
      >
        <p className="type-body-strong break-words">{item.title}</p>
        <div className="type-body text-text-secondary break-words [&_a]:underline">
          <Suspense fallback={<PlainMessage>{item.message}</PlainMessage>}>
            <NotificationMarkdown>{item.message}</NotificationMarkdown>
          </Suspense>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="type-caption text-text-secondary">
            {!Number.isNaN(date.getTime()) && (
              <DateValue
                value={date}
                epoch={item.epoch}
                hideEpoch={
                  votingIds.has(item.id) && (item.epoch ?? null) === null
                }
              />
            )}
            {!item.isRead && <> · {t('unread')}</>}
          </span>
          <Button
            variant="text"
            disabled={pending}
            aria-label={t(item.isRead ? 'markUnreadItem' : 'markReadItem', {
              title: item.title,
            })}
            onClick={() => mark([item.id], !item.isRead)}
          >
            {t(item.isRead ? 'markUnread' : 'markRead')}
          </Button>
        </div>
      </li>
    );
  }

  function caughtUp() {
    return (
      <div className="border-border-subtle border-b px-4 py-6 last:border-0">
        <p className="type-body-strong">{t('empty')}</p>
        <p className="type-body text-text-secondary mt-2">{t('emptyDetail')}</p>
      </div>
    );
  }

  function contents() {
    if (!signedIn)
      return (
        <div className="px-4 py-6">
          <p className="type-body mb-4">{t('signedOut')}</p>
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
    if (!recipientId && !governance)
      return (
        <p role="alert" className="type-body px-4 py-6">
          {t('sessionUnavailable')}
        </p>
      );
    if (waiting)
      return (
        <p role="status" className="type-body px-4 py-6">
          {t('loading')}
        </p>
      );
    if (failed)
      return (
        <div className="px-4 py-6">
          <p role="alert" className="type-body-strong">
            {t('error')}
          </p>
          <p className="type-body text-text-secondary mt-2 mb-4">
            {t('errorDetail')}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              void refresh();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      );
    if (items.length === 0) return caughtUp();
    // All read still lists read items, so each keeps its Mark as unread action.
    return (
      <>
        {unread.length === 0 && caughtUp()}
        <ul aria-label={t('title')}>{items.map(notification)}</ul>
        {updateError && (
          <p role="alert" className="type-caption text-status-danger px-4 py-2">
            {t('updateError')}
          </p>
        )}
        {unread.length > 0 && (
          <div className="border-border-subtle border-t p-2">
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
          </div>
        )}
      </>
    );
  }

  return (
    <Popover
      onOpenChange={(open) => {
        if (open && governance) void voting.refetch();
      }}
    >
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
              className="bg-action-primary text-action-on-primary type-caption-strong absolute -top-1 -right-1 flex min-h-5 min-w-5 items-center justify-center rounded-full px-1"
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
        className="border-border-control bg-surface-raised text-text-primary rounded-medium z-50 max-h-[var(--available-height,80vh)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto border shadow-lg"
      >
        <PopoverTitle className="type-body-strong border-border-subtle border-b px-4 py-3">
          {t('title')}
        </PopoverTitle>
        {contents()}
        <NotificationSubscriptions session={governance} />
      </PopoverContent>
    </Popover>
  );
}
