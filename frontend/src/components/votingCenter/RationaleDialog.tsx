'use client';

import { useState, type ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import type { RationaleScope } from '@/lib/votingCenterRationale.types';
import type { ActionReview } from '@/services/requests/votingCenter';
import { RationaleDraftPage } from './RationaleDraftPage';

/** The rationale editor over the current page, so drafting does not leave the action or the queue. */
export function RationaleDialog({
  scope,
  action,
  trigger,
  onClose,
}: {
  scope: RationaleScope;
  action: Pick<ActionReview, 'action' | 'title' | 'type'> &
    Partial<Pick<ActionReview, 'signals'>>;
  trigger: ReactElement;
  /** Runs after the dialog closes, so the page can re-read the saved draft. */
  onClose?: () => void;
}) {
  const v = useTranslations('votingCenter');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = (next: boolean) => {
    if (!next && busy) return;
    setOpen(next);
    if (!next) onClose?.();
  };
  return (
    <Modal
      size="full"
      focusTitle
      dismissible={!busy}
      hideCloseButton={busy}
      open={open}
      onOpenChange={change}
      trigger={trigger}
      title={action.title ?? v('review.untitled')}
    >
      {open && (
        <RationaleDraftPage
          scope={scope}
          action={action}
          onClose={() => change(false)}
          onBusyChange={setBusy}
        />
      )}
    </Modal>
  );
}
