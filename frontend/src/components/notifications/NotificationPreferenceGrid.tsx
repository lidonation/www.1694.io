'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import {
  isSessionRejected,
  rememberNotificationLanguage,
} from '@/hooks/notificationSession';
import {
  notificationPreferencesKey,
  updateNotificationPreference,
  useNotificationPreferences,
  type NotificationChannel,
  type NotificationPreference,
} from '@/hooks/useNotificationPreferences';
import {
  chatConfig,
  useChatChannelStatuses,
} from '@/hooks/useChatNotifications';
import { responseStatus } from '@/services/requests/votingCenter';

const card = 'border-border-subtle bg-surface-raised rounded-large border';
const cell =
  'border-border-subtle border-b px-1.5 py-2.5 text-center tablet:px-3';
const tile =
  'rounded-small type-caption-strong flex size-6 items-center justify-center text-white';

export function NotificationPreferenceGrid({
  session,
}: {
  session: GovernanceSession;
}) {
  const t = useTranslations('notificationMenu.preferences');
  const channelName = (channel: NotificationChannel) =>
    // A brand is the same in every language; the inbox and email are not brands.
    channel === 'site' || channel === 'email'
      ? t(`channel.${channel}`)
      : chatConfig(channel).name;
  const client = useQueryClient();
  const query = useNotificationPreferences(session);
  const locale = useLocale();
  const chats = useChatChannelStatuses(session);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);

  // A channel becomes a column once it is connected; the inbox always is.
  const linked = chats
    .filter(({ data }) => data?.enabled && data.connected)
    .map(({ channel }) => channel);
  const broken = (channel: NotificationChannel) =>
    chats.some(
      (chat) => chat.channel === channel && (chat.data?.failed ?? 0) > 0,
    );
  const channels: NotificationChannel[] = ['site', ...linked];
  // Past four columns a phone has no room for names: headers keep the brand tile, the name
  // stays for screen readers and as a tooltip.
  const compact = channels.length > 4;
  const fixed = (row: NotificationPreference, channel: NotificationChannel) =>
    row.fixed?.includes(channel) ?? false;

  async function change(
    row: NotificationPreference,
    channel: NotificationChannel,
    enabled: boolean,
  ) {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    setError('');
    const key = notificationPreferencesKey(session);
    const previous = client.getQueryData<NotificationPreference[]>(key);
    client.setQueryData<NotificationPreference[]>(key, (rows) =>
      rows?.map((item) =>
        item.event === row.event
          ? { ...item, channels: { ...item.channels, [channel]: enabled } }
          : item,
      ),
    );
    try {
      await updateNotificationPreference(
        { event: row.event, channel, enabled },
        session,
        locale,
      );
      rememberNotificationLanguage(client, session, locale);
    } catch (cause) {
      client.setQueryData(key, previous);
      setError(
        t(
          isSessionRejected(responseStatus(cause))
            ? 'sessionError'
            : 'updateError',
        ),
      );
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  return (
    <section className={card} aria-labelledby="notification-preferences">
      <div className="border-border-subtle border-b px-[18px] py-3.5">
        <h2 id="notification-preferences" className="type-title-sm">
          {t('title')}
        </h2>
      </div>
      {query.isPending ? (
        <p role="status" className="type-body-small px-[18px] py-4">
          {t('loading')}
        </p>
      ) : query.isError ? (
        <div className="px-[18px] py-4">
          <p role="alert" className="type-body-small">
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
      ) : (
        <table
          className="type-body-small w-full border-collapse"
          aria-busy={saving}
        >
          <thead>
            <tr>
              <th
                scope="col"
                className={cx(
                  cell,
                  'type-caption text-text-secondary pl-[18px] text-start align-bottom font-normal',
                )}
              >
                {t('when')}
              </th>
              {channels.map((channel) => (
                <th
                  key={channel}
                  scope="col"
                  className={cx(
                    cell,
                    'tablet:w-28 align-bottom font-semibold',
                    broken(channel) && 'bg-status-warning-bg',
                  )}
                >
                  <span
                    className="flex flex-col items-center gap-1"
                    title={compact ? channelName(channel) : undefined}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        tile,
                        channel === 'site'
                          ? 'bg-text-primary text-surface-raised'
                          : chatConfig(channel).tile,
                      )}
                    >
                      {channel === 'site' ? '1' : chatConfig(channel).letter}
                    </span>
                    <span className={cx(compact && 'max-tablet:sr-only')}>
                      {channelName(channel)}
                    </span>
                    {broken(channel) && (
                      <span
                        className={cx(
                          compact && 'max-tablet:sr-only',
                          'rounded-pill bg-status-warning-bg text-status-warning type-caption-strong border-status-warning border px-2 py-0.5',
                        )}
                      >
                        {t('relink')}
                      </span>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>*]:border-b-0">
            {query.data.map((row) => (
              <tr key={row.event}>
                <th
                  scope="row"
                  className={cx(cell, 'pl-[18px] text-start font-normal')}
                >
                  {t(`event.${row.event}`)}
                </th>
                {channels.map((channel) => {
                  const value = row.channels[channel];
                  const alwaysOn = fixed(row, channel)
                    ? t('alwaysOn', { channel: channelName(channel) })
                    : undefined;
                  return (
                    <td
                      key={channel}
                      className={cx(
                        cell,
                        broken(channel) && 'bg-status-warning-bg',
                      )}
                    >
                      {value === null ? (
                        <span
                          className="text-text-secondary"
                          title={t('unavailable', {
                            channel: channelName(channel),
                          })}
                        >
                          <span aria-hidden="true">–</span>
                          <span className="sr-only">
                            {t('unavailable', {
                              channel: channelName(channel),
                            })}
                          </span>
                        </span>
                      ) : (
                        <Checkbox
                          checked={value}
                          disabled={
                            saving ||
                            query.isPlaceholderData ||
                            alwaysOn !== undefined
                          }
                          title={alwaysOn}
                          aria-description={alwaysOn}
                          aria-label={t('cell', {
                            event: t(`event.${row.event}`),
                            channel: channelName(channel),
                          })}
                          onCheckedChange={(next) =>
                            void change(row, channel, next === true)
                          }
                          className={cx(
                            'border-border-control bg-surface-raised inline-flex size-[22px] items-center justify-center rounded-[5px] border-[1.5px] align-middle',
                            'data-checked:border-action-primary data-checked:bg-action-primary data-checked:text-action-on-primary',
                            alwaysOn
                              ? 'cursor-default data-disabled:opacity-60'
                              : 'cursor-pointer data-disabled:cursor-progress',
                            focusRing,
                          )}
                        >
                          <CheckboxIndicator className="flex">
                            <Icon name="check" size={16} />
                          </CheckboxIndicator>
                        </Checkbox>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!query.isPending && !query.isError && linked.length === 0 && (
        <p className="type-body-small text-text-secondary border-border-subtle border-t px-[18px] py-3">
          {t('connectHint')}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="type-caption text-status-danger border-border-subtle border-t px-[18px] py-3"
        >
          {error}
        </p>
      )}
    </section>
  );
}
