'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/classes';
import { responseStatus } from '@/services/requests/votingCenter';
import {
  updateChatNotifications,
  type ChatLink,
  type ChatStatus,
} from '@/hooks/useChatNotifications';

type Test = 'idle' | 'sending' | 'delivered' | 'failed' | 'wait' | 'error';
type StepState = 'done' | 'current' | 'upcoming';

/**
 * The guided Discord setup: connect the account (verified live by polling status), make
 * sure the bot shares a server with the person, then prove it with a real test DM.
 */
export function DiscordSetup({
  session,
  status,
  link,
  busy,
  onNewLink,
  onClose,
}: {
  session: GovernanceSession;
  status: ChatStatus;
  /** The pending consent link; absent when re-checking an existing connection. */
  link: ChatLink | null;
  busy: boolean;
  onNewLink: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  const [test, setTest] = useState<Test>('idle');
  const connected = status.connected;
  const delivered = test === 'delivered';
  const invite = link?.invite ?? status.invite ?? null;
  const install = link?.install ?? status.install ?? null;

  async function sendTest() {
    setTest('sending');
    try {
      const { data } = await updateChatNotifications(
        'discord',
        'test',
        session,
      );
      setTest(data.delivered ? 'delivered' : 'failed');
    } catch (cause) {
      setTest(responseStatus(cause) === 429 ? 'wait' : 'error');
    }
  }

  const steps: { state: StepState; title: string; body: ReactNode }[] = [
    {
      state: connected ? 'done' : 'current',
      title: t('discordStepAccount'),
      body: connected ? (
        <p>{t('discordStepAccountDone')}</p>
      ) : (
        <>
          <p>{t('discordStepAccountDetail')}</p>
          {link && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="primary" href={link.url} external>
                {t('discordOpen')}
              </Button>
              <Button variant="text" disabled={busy} onClick={onNewLink}>
                {t('discordNewLink')}
              </Button>
            </div>
          )}
          <p className="type-caption text-text-secondary mt-2">
            <span
              aria-hidden="true"
              className="bg-status-info mr-2 inline-block size-2 animate-pulse rounded-full motion-reduce:animate-none"
            />
            {t('discordStepAccountWaiting')}
          </p>
        </>
      ),
    },
    {
      state: !connected ? 'upcoming' : delivered ? 'done' : 'current',
      title: t('discordStepReach'),
      body: connected && !delivered && (
        <>
          <p>{t('discordStepReachDetail')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {invite && (
              <Button variant="secondary" href={invite} external>
                {t('discordJoinServer')}
              </Button>
            )}
            {install && (
              <Button variant="secondary" href={install} external>
                {t('discordInstallBot')}
              </Button>
            )}
          </div>
          {install && (
            <p className="type-caption text-text-secondary mt-1">
              {t('discordInstallHint')}
            </p>
          )}
          <div className="mt-3">
            <Button
              variant="primary"
              disabled={test === 'sending'}
              aria-busy={test === 'sending' || undefined}
              onClick={() => void sendTest()}
            >
              {t(test === 'sending' ? 'discordTesting' : 'discordTest')}
            </Button>
          </div>
          {(test === 'failed' || test === 'wait' || test === 'error') && (
            <p role="alert" className="type-caption text-status-danger mt-2">
              {t(
                test === 'failed'
                  ? 'discordTestFailed'
                  : test === 'wait'
                    ? 'discordTestWait'
                    : 'discordTestError',
              )}
            </p>
          )}
        </>
      ),
    },
    {
      state: delivered ? 'current' : 'upcoming',
      title: t('discordStepDone'),
      body: delivered && (
        <>
          <p>{t('discordTestDelivered')}</p>
          <div className="mt-2">
            <Button variant="primary" onClick={onClose}>
              {t('discordFinish')}
            </Button>
          </div>
        </>
      ),
    },
  ];

  return (
    <section
      data-testid="discord-setup"
      aria-labelledby="discord-setup-title"
      className="border-border-subtle bg-surface-raised rounded-medium border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id="discord-setup-title" className="type-body-strong">
          {t('discordSetupTitle')}
        </h3>
        {!delivered && (
          <Button variant="text" onClick={onClose}>
            {t('discordCancel')}
          </Button>
        )}
      </div>
      {/* Announces each verified milestone without moving focus. */}
      <p role="status" className="sr-only">
        {delivered
          ? t('discordTestDelivered')
          : connected
            ? t('discordStepAccountDone')
            : ''}
      </p>
      <ol className="mt-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            aria-current={step.state === 'current' ? 'step' : undefined}
            data-step-state={step.state}
            className="relative flex gap-3 pb-4 last:pb-0"
          >
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cx(
                  'absolute top-8 bottom-0 left-[13px] w-0.5',
                  step.state === 'done'
                    ? 'bg-status-success'
                    : 'bg-border-subtle',
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cx(
                'type-caption-strong flex size-7 shrink-0 items-center justify-center rounded-full border-2',
                step.state === 'done' &&
                  'border-status-success bg-status-success-bg text-status-success',
                step.state === 'current' &&
                  'border-action-primary text-action-primary',
                step.state === 'upcoming' &&
                  'border-border-subtle text-text-secondary',
              )}
            >
              {step.state === 'done' ? (
                <Icon name="check" size={16} />
              ) : (
                index + 1
              )}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p
                className={cx(
                  'type-body-strong',
                  step.state === 'upcoming' && 'text-text-secondary',
                )}
              >
                {step.title}
                <span className="sr-only">
                  {' '}
                  {t(
                    step.state === 'done'
                      ? 'discordStepStateDone'
                      : step.state === 'current'
                        ? 'discordStepStateCurrent'
                        : 'discordStepStateUpcoming',
                  )}
                </span>
              </p>
              {step.body && (
                <div className="type-body-small text-text-primary mt-1">
                  {step.body}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
