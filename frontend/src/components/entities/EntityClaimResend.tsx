'use client';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { resendClaim } from '@/services/requests/entityClaims';
import { Button } from '@/components/ui/Button';

/** Sends a fresh confirmation link for the signed-in claimant's own claim. */
export function EntityClaimResend({ id }: { id: string }) {
  const t = useTranslations('entityClaim');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const busy = useRef(false);
  async function resend() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await resendClaim(id);
      setMessage('resent');
    } catch {
      setMessage('resendFailed');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <>
      <Button
        data-agent-confirm={t('resend')}
        pending={pending}
        pendingLabel={t('sending')}
        onClick={() => void resend()}
      >
        {t('resend')}
      </Button>
      {message && <p role="status">{t(message)}</p>}
    </>
  );
}
