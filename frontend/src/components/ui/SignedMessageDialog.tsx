'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Badge } from './Badge';
import { Modal } from './Modal';
import type {
  MessageChallenge,
  SignedMessageState,
} from './signedMessage.types';

export function SignedMessageDialog({
  state,
  title,
  status,
  onClose,
  finalFocus,
  preview,
  challenge,
  copyMessage,
  children,
  actions,
  busy = false,
}: {
  state: SignedMessageState;
  title: string;
  status: string;
  onClose: () => void;
  finalFocus?: ComponentProps<typeof Modal>['finalFocus'];
  preview?: {
    badge: string;
    network: string;
    heading: string;
    intro?: string;
    statement: ReactNode;
  };
  challenge?: MessageChallenge & { heading: string; expiry: string };
  copyMessage?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  busy?: boolean;
}) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      finalFocus={finalFocus}
      title={title}
      focusTitle
      largeTargets
      size="wallet"
      dismissible={!busy}
      hideCloseButton={busy}
    >
      <div
        className="gap-space-4 flex min-w-0 flex-col wrap-anywhere"
        data-signing-state={state}
      >
        <p
          role="status"
          aria-atomic="true"
          className={status ? 'type-body' : 'sr-only'}
        >
          {state === 'waiting' && (
            <span
              aria-hidden="true"
              className="me-space-2 rounded-pill inline-block size-4 border-2 border-current border-e-transparent motion-safe:animate-spin"
            />
          )}
          {status}
        </p>
        {preview && (
          <>
            <div className="gap-space-2 flex flex-wrap items-center">
              <Badge kind="neutral" outlined>
                {preview.badge}
              </Badge>
              <span>{preview.network}</span>
            </div>
            {preview.intro && <p>{preview.intro}</p>}
            <section className="rounded-medium border-border-subtle gap-space-2 p-space-4 flex flex-col border">
              <h3 className="type-body-strong">{preview.heading}</h3>
              {preview.statement}
            </section>
          </>
        )}
        {challenge && (
          <section className="gap-space-2 flex min-w-0 flex-col items-start">
            <h3 className="type-body-strong">{challenge.heading}</h3>
            <pre
              className="rounded-medium border-border-subtle p-space-3 w-full min-w-0 border font-mono wrap-anywhere whitespace-pre-wrap select-text"
              translate="no"
              lang="en"
              dir="ltr"
            >
              {challenge.message}
            </pre>
            <p>{challenge.expiry}</p>
            {copyMessage}
          </section>
        )}
        {children}
        {actions && (
          <div className="gap-space-3 flex flex-wrap [&>button]:max-w-full [&>button]:whitespace-normal">
            {actions}
          </div>
        )}
      </div>
    </Modal>
  );
}
