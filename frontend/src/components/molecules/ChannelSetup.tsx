'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { GovernanceSession } from '@/auth/governanceSession';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/classes';
import { responseStatus } from '@/services/requests/votingCenter';
import { testBrowser } from '@/hooks/browserPush';
import {
  chatConfig,
  updateChatNotifications,
  type ChatChannel,
  type ChatLink,
  type ChatStatus,
} from '@/hooks/useChatNotifications';

type Test = 'idle' | 'sending' | 'delivered' | 'failed' | 'wait' | 'error';
type StepState = 'done' | 'current' | 'upcoming';

/**
 * The guided setup for any chat channel with `guided` in the registry: connect the account
 * (verified live by polling status), make sure the channel can reach the person (Discord:
 * share a server with the bot), then prove it with a real test message.
 */
export function ChannelSetup({
  channel,
  session,
  status,
  link,
  busy,
  accountForm,
  onNewLink,
  onClose,
}: {
  channel: ChatChannel;
  session: GovernanceSession;
  status: ChatStatus;
  /** The pending consent link; absent when re-checking an existing connection. */
  link: ChatLink | null;
  busy: boolean;
  /** Asked before there is a link: the address to confirm. */
  accountForm?: ReactNode;
  onNewLink: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('notificationMenu.subscriptions');
  // Each guided channel supplies its own copy under `<channel><Key>` with the same arguments.
  const m = (key: string, values?: Record<string, string>) =>
    t(`${channel}${key}` as 'discordTest', values);
  const [test, setTest] = useState<Test>('idle');
  // A confirmation belongs to the code it copied; a new code starts without one.
  const [copied, setCopied] = useState<string | null>(null);
  const connected = status.connected;
  const delivered = test === 'delivered';
  const invite = link?.invite ?? status.invite ?? null;
  const install = link?.install ?? status.install ?? null;

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
    } catch {
      setCopied(null);
    }
  }

  async function sendTest() {
    setTest('sending');
    try {
      const { data } = await (chatConfig(channel).browser
        ? testBrowser(session)
        : updateChatNotifications(channel, 'test', session));
      setTest(data.delivered ? 'delivered' : 'failed');
    } catch (cause) {
      setTest(responseStatus(cause) === 429 ? 'wait' : 'error');
    }
  }

  const steps: { state: StepState; title: string; body: ReactNode }[] = [
    {
      state: connected ? 'done' : 'current',
      title: m('StepAccount'),
      body: connected ? (
        <p>{m('StepAccountDone')}</p>
      ) : accountForm ? (
        accountForm
      ) : (
        <>
          <p>{m('StepAccountDetail', { address: link?.address ?? '' })}</p>
          {link?.code && link.number && (
            <div className="mt-2">
              <p>{m('StepCode', { number: link.number })}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code
                  translate="no"
                  className="type-body-strong bg-surface-sunken rounded-small px-2 py-1 font-mono tracking-widest"
                >
                  {link.code}
                </code>
                <Button
                  variant="text"
                  onClick={() => void copyCode(link.code ?? '')}
                >
                  {m('CopyCode')}
                </Button>
              </div>
              <p
                role="status"
                className="type-caption text-text-secondary mt-1 empty:hidden"
              >
                {copied === link.code ? m('CodeCopied') : ''}
              </p>
            </div>
          )}
          {link && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {link.url && (
                <Button variant="primary" href={link.url} external>
                  {m('Open')}
                </Button>
              )}
              <Button variant="text" disabled={busy} onClick={onNewLink}>
                {m('NewLink')}
              </Button>
            </div>
          )}
          <p className="type-caption text-text-secondary mt-2">
            <span
              aria-hidden="true"
              className="bg-status-info mr-2 inline-block size-2 animate-pulse rounded-full motion-reduce:animate-none"
            />
            {m('StepAccountWaiting')}
          </p>
        </>
      ),
    },
    {
      state: !connected ? 'upcoming' : delivered ? 'done' : 'current',
      title: m('StepReach'),
      body: connected && !delivered && (
        <>
          <p>{m('StepReachDetail')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {invite && (
              <Button variant="secondary" href={invite} external>
                {m('JoinServer')}
              </Button>
            )}
            {install && (
              <Button variant="secondary" href={install} external>
                {m('InstallBot')}
              </Button>
            )}
          </div>
          {install && (
            <p className="type-caption text-text-secondary mt-1">
              {m('InstallHint')}
            </p>
          )}
          <div className="mt-3">
            <Button
              variant="primary"
              disabled={test === 'sending'}
              aria-busy={test === 'sending' || undefined}
              onClick={() => void sendTest()}
            >
              {m(
                test === 'sending'
                  ? 'Testing'
                  : test === 'idle'
                    ? 'Test'
                    : 'TestRetry',
              )}
            </Button>
          </div>
          {(test === 'failed' || test === 'wait' || test === 'error') && (
            <p role="alert" className="type-caption text-status-danger mt-2">
              {m(
                test === 'failed'
                  ? 'TestFailed'
                  : test === 'wait'
                    ? 'TestWait'
                    : 'TestError',
              )}
            </p>
          )}
        </>
      ),
    },
    {
      state: delivered ? 'current' : 'upcoming',
      title: m('StepDone'),
      body: delivered && (
        <>
          <p>{m('TestDelivered')}</p>
          <div className="mt-2">
            <Button variant="primary" onClick={onClose}>
              {m('Finish')}
            </Button>
          </div>
        </>
      ),
    },
  ];

  return (
    <section
      data-testid={`${channel}-setup`}
      aria-labelledby={`${channel}-setup-title`}
      className="border-border-subtle bg-surface-raised rounded-medium border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id={`${channel}-setup-title`} className="type-body-strong">
          {m('SetupTitle')}
        </h3>
        {!delivered && (
          <Button variant="text" onClick={onClose}>
            {m('Cancel')}
          </Button>
        )}
      </div>
      {/* Announces each verified milestone without moving focus. */}
      <p role="status" className="sr-only">
        {delivered ? m('TestDelivered') : connected ? m('StepAccountDone') : ''}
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
                  {m(
                    step.state === 'done'
                      ? 'StepStateDone'
                      : step.state === 'current'
                        ? 'StepStateCurrent'
                        : 'StepStateUpcoming',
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
