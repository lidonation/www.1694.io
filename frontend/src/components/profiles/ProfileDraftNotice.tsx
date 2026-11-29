'use client';

import { useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useProfileDraft } from '@/hooks/useProfileDraft';

export function ProfileDraftNotice({
  drepId,
  continueHref,
  onContinue,
  afterDiscardFocus,
}: {
  drepId: string;
  continueHref: string;
  onContinue?: () => void;
  afterDiscardFocus: () => HTMLElement | null;
}) {
  const t = useTranslations('profileOwner');
  const format = useFormatter();
  const draft = useProfileDraft(drepId);
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [failed, setFailed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const removedRef = useRef(false);

  if (!draft.ready || !draft.draft) return null;

  const discard = async () => {
    setDiscarding(true);
    const removed = await draft.retire();
    removedRef.current = removed;
    setDiscarding(false);
    setFailed(!removed);
    if (removed) setConfirming(false);
  };

  return (
    <aside
      aria-label={t('title')}
      className="border-border-subtle bg-surface-raised rounded-large flex min-w-0 flex-col gap-3 border p-6 wrap-anywhere"
    >
      <p className="type-body-small">
        {t('notice', {
          date: format.dateTime(draft.draft.savedAt, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }),
        })}
      </p>
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
        <Button href={continueHref} onClick={onContinue}>
          {t('continue')}
        </Button>
        <Modal
          open={confirming}
          onOpenChange={setConfirming}
          dismissible={!discarding}
          hideCloseButton
          title={t('discardTitle')}
          finalFocus={() =>
            removedRef.current ? afterDiscardFocus() : triggerRef.current
          }
          trigger={
            <Button ref={triggerRef} variant="secondary">
              {t('discard')}
            </Button>
          }
          actions={
            <>
              <Button
                disabled={discarding}
                onClick={() => setConfirming(false)}
              >
                {t('keep')}
              </Button>
              <Button
                variant="secondary"
                disabled={discarding}
                onClick={discard}
              >
                {t('discard')}
              </Button>
            </>
          }
        >
          <p>{t('discardBody')}</p>
          {failed && <p role="alert">{t('discardFailed')}</p>}
        </Modal>
      </div>
    </aside>
  );
}
