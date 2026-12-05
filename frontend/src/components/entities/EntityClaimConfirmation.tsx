'use client';
import { z } from 'zod';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { claimConfirmationFragment } from '@/lib/entityClaim';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import {
  confirmClaim,
  readClaim,
  ClaimRequestError,
} from '@/services/requests/entityClaims';
import { Button } from '@/components/ui/Button';
import { EntityClaimResend } from './EntityClaimResend';
export function EntityClaimConfirmation() {
  const t = useTranslations('entityClaim');
  const { isAuthenticated, requestSignIn } = useAuth();
  const [state, setState] = useState('confirmReady');
  const [link, setLink] =
    useState<ReturnType<typeof claimConfirmationFragment>>(null);
  const [canResend, setCanResend] = useState(false);
  const busy = useRef(false);
  const captured = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const parsed = claimConfirmationFragment(window.location.hash);
    const prior = z.uuid().safeParse(window.history.state?.entityClaimId);
    const recovered =
      parsed ?? (prior.success ? { id: prior.data, token: '' } : null);
    window.history.replaceState(
      { ...window.history.state, entityClaimId: recovered?.id },
      '',
      window.location.pathname + window.location.search,
    );
    queueMicrotask(() => {
      setLink(recovered);
      if (!parsed) setState('expired');
    });
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [state]);
  // Read once per session and link, not on every confirm state change.
  const confirmed = state === 'confirmed';
  useEffect(() => {
    let current = true;
    if (isAuthenticated && link && !confirmed)
      readClaim(link.id)
        .then((claim) => {
          if (current) {
            if (claim.emailConfirmedAt) setState('already');
            else setCanResend(claim.state === 'submitted');
          }
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [isAuthenticated, link, confirmed]);
  async function confirm() {
    if (!link || busy.current) return;
    busy.current = true;
    setState('confirming');
    try {
      await confirmClaim(link.id, link.token);
      setState('confirmed');
    } catch (error) {
      setState(
        error instanceof ClaimRequestError && error.status === 400
          ? 'expired'
          : 'confirmFailed',
      );
    } finally {
      busy.current = false;
    }
  }
  return (
    <div className="base_container py-space-6 gap-space-4 flex max-w-2xl flex-col items-start">
      <h1 ref={heading} tabIndex={-1} className="type-title-xl">
        {t(state)}
      </h1>
      <p className="type-body">
        {t(
          state === 'confirmed' || state === 'already'
            ? 'confirmedBody'
            : 'confirmationBody',
        )}
      </p>
      {link &&
        (state === 'confirmReady' ||
          state === 'confirmFailed' ||
          state === 'confirming') && (
          <Button
            data-agent-confirm={t('confirm')}
            pending={state === 'confirming'}
            pendingLabel={t('confirming')}
            onClick={() => void confirm()}
          >
            {t('confirm')}
          </Button>
        )}
      {state === 'expired' && !isAuthenticated && link && (
        <Button onClick={() => requestSignIn()}>{t('signInResend')}</Button>
      )}
      {state === 'expired' && isAuthenticated && canResend && link && (
        <EntityClaimResend id={link.id} />
      )}
      <Button variant="secondary" href={entityDirectoryPath}>
        {t('directory')}
      </Button>
    </div>
  );
}
