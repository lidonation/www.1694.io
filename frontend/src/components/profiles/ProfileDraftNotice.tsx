'use client';
import { DateValue } from '@/components/formatting/Values';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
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
      className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex min-w-0 flex-col border wrap-anywhere"
    >
      <p className="type-body-small">
        {t.rich('notice', {
          date: () => <DateValue value={draft.draft!.savedAt} />,
        })}
      </p>
      <div className="gap-space-3 flex flex-col md:flex-row md:flex-wrap">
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
