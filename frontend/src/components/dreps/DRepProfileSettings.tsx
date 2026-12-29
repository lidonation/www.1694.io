'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { useWallet } from '@/context/globalContext';
import { PATHS } from '@/constants/paths';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { profileKind } from '@/components/profiles/profileStates';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useOpenTransaction } from '@/hooks/useOpenTransaction';
import { useReceipts } from '@/hooks/useReceipts';
import {
  pendingReceipt,
  receiptId,
  transactionPath,
} from '@/lib/transactions/receipts';

type State =
  | 'confirm'
  | 'preparing'
  | 'waiting'
  | 'sending'
  | 'wrongKey'
  | 'declined'
  | 'signFailed'
  | 'prepareFailed'
  | 'rejected'
  | 'retired';

export function DRepProfileSettings({ drepId }: { drepId: string }) {
  const t = useTranslations('drepRetirement');
  const ownership = useProfileOwnership(drepId);
  const { dRep, isDRepLoading, fetchError, refetch } = useGetSingleDRepQuery(
    ownership.isOwner ? drepId : undefined,
  );
  const renderBody = () => {
    if (ownership.state === 'checking' || isDRepLoading)
      return <p role="status">{t('loading')}</p>;
    if (
      ownership.state === 'unavailable' ||
      (ownership.isOwner && (fetchError || !dRep?.view))
    )
      return (
        <>
          <p>{t('unavailable')}</p>
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                ownership.state === 'unavailable'
                  ? ownership.retry()
                  : refetch().then(() => undefined)
              }
            >
              {t('retry')}
            </Button>
          </div>
        </>
      );
    if (!ownership.isOwner || !dRep || profileKind(dRep) !== 'drep')
      return <p>{t('ownerOnly')}</p>;
    return (
      <OwnerSettings
        key={dRep.view}
        drepId={dRep.view!}
        alreadyRetired={dRep.retired}
        profileName={dRep.drep_name}
        onChainActive={dRep.active}
      />
    );
  };
  return (
    <div className="base_container gap-space-5 py-space-6 flex min-w-0 flex-col">
      <Breadcrumbs
        items={[
          { label: t('profile'), href: PATHS.drepProfile(drepId) },
          { label: t('title') },
        ]}
      />
      <div className="gap-space-3 flex flex-wrap items-center justify-between">
        <h1 className="type-title-xl">{t('title')}</h1>
        <NetworkLabel network={CONFIGURED_NETWORK} />
      </div>
      {renderBody()}
    </div>
  );
}

function OwnerSettings({
  drepId,
  alreadyRetired,
  profileName,
  onChainActive,
}: {
  drepId: string;
  alreadyRetired: boolean;
  profileName?: string | null;
  onChainActive: boolean;
}) {
  const t = useTranslations('drepRetirement');
  const { walletApi } = useWallet();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [state, setState] = useState<State>('confirm');
  const openTransaction = useOpenTransaction();
  const pending = pendingReceipt(
    useReceipts(),
    (subject) => subject.kind === 'retirement' && subject.drepId === drepId,
  );
  const active = useRef(false);
  const session = useRef<{ api: typeof walletApi } | null>(null);
  const inputId = useId();
  const hintId = useId();
  const cancelId = useId();
  const retiredHeading = useRef<HTMLHeadingElement>(null);
  const retired = alreadyRetired || state === 'retired';
  const activeStatus = onChainActive ? 'active' : 'inactive';
  const busy = ['preparing', 'waiting', 'sending'].includes(state);
  const matches = typed === drepId;
  const mismatch = typed !== '' && !matches;
  useEffect(() => {
    const current = { api: walletApi };
    session.current = current;
    return () => {
      session.current = null;
    };
  }, [walletApi]);

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.getSingleDRepKey],
      }),
      queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.getDRepRegStatusKey],
      }),
    ]);

  const retire = async () => {
    if (!matches || active.current || retired || pending) return;
    active.current = true;
    const attempt = session.current;
    setState('preparing');
    try {
      const { retireDRep } = await import('@/lib/cardano/drepRetirement');
      const outcome = await retireDRep({
        api: walletApi,
        drepId,
        isCurrent: () => attempt !== null && session.current === attempt,
        onPhase: setState,
      });
      if (outcome.state === 'submitted') {
        openTransaction({
          transactions: [{ hash: outcome.hash }],
          subject: { kind: 'retirement', drepId },
        });
        return;
      }
      if (outcome.state === 'retired') void invalidate();
      setState(outcome.state);
    } catch {
      setState('prepareFailed');
    } finally {
      active.current = false;
    }
  };

  return (
    <div className="gap-space-6 grid items-start lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="gap-space-4 flex min-w-0 flex-col">
        {profileName && (
          <p className="type-title-sm wrap-anywhere">{profileName}</p>
        )}
        {retired ? (
          <section className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border">
            <h2 className="type-title-sm" ref={retiredHeading} tabIndex={-1}>
              {t('retiredTitle')}
            </h2>
            <p>{t('retiredBody')}</p>
            <div>
              <Button href={PATHS.registerDrep}>{t('register')}</Button>
            </div>
          </section>
        ) : (
          <section className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border">
            <h2 className="type-title-sm">{t('updateTitle')}</h2>
            <p>{t('updateBody')}</p>
            <div>
              <Button
                variant="secondary"
                href={PATHS.editDrepProfileFor(drepId)}
              >
                {t('updateTitle')}
              </Button>
            </div>
          </section>
        )}
        <section className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border">
          <h2 className="type-title-sm">{t('registrationTitle')}</h2>
          <dl className="type-body-small gap-space-2 grid min-w-0 sm:grid-cols-[minmax(5rem,auto)_minmax(0,1fr)]">
            <dt className="type-label">{t('registrationStatus')}</dt>
            <dd className="text-text-secondary">
              {t(retired ? 'retiredTitle' : activeStatus)}
            </dd>
            <dt className="type-label">{t('drepId')}</dt>
            <dd className="text-text-secondary wrap-anywhere">{drepId}</dd>
          </dl>
        </section>
        <Dialog
          open={open}
          dismissible={!busy}
          onOpenChange={(next) => {
            if (active.current && !next) return;
            setOpen(next);
            if (!next && !retired) {
              setTyped('');
              setState('confirm');
            }
          }}
        >
          {!retired && (
            <section className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border">
              <h2 className="type-title-sm">{t('retireTitle')}</h2>
              <p>{t('retireBody')}</p>
              <div>
                {pending ? (
                  <Button href={transactionPath(receiptId(pending))}>
                    {t('viewStatus')}
                  </Button>
                ) : (
                  <DialogTrigger render={<Button>{t('retireTitle')}</Button>} />
                )}
              </div>
            </section>
          )}
          <DialogContent
            initialFocus={() => document.getElementById(cancelId)}
            finalFocus={() => retiredHeading.current ?? undefined}
            className="border-border-subtle bg-surface-raised text-text-primary rounded-large gap-space-4 p-space-5 backdrop:bg-overlay-scrim fixed inset-0 m-auto flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg flex-col overflow-y-auto border shadow-xl"
          >
            <DialogTitle className="type-title-lg">
              {t('retireTitle')}
            </DialogTitle>
            {!retired && (
              <>
                <ul className="type-body-small text-text-secondary space-y-space-2 ps-space-5 list-disc">
                  {(['votes', 'delegators', 'deposit', 'fee'] as const).map(
                    (item) => (
                      <li key={item}>{t(item)}</li>
                    ),
                  )}
                </ul>
                <form
                  className="gap-space-3 flex flex-col"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void retire();
                  }}
                >
                  <label htmlFor={inputId} className="type-label">
                    {t('label')}
                  </label>
                  <p id={hintId} className="type-body-small wrap-anywhere">
                    {drepId}
                  </p>
                  <input
                    id={inputId}
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                    aria-invalid={mismatch || undefined}
                    aria-describedby={
                      mismatch ? `${hintId} ${hintId}-error` : hintId
                    }
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    readOnly={busy}
                    className="border-border-control bg-surface-raised rounded-medium p-space-3 min-w-0 border"
                  />
                  {mismatch && <p id={`${hintId}-error`}>{t('mismatch')}</p>}
                  <div className="gap-space-2 flex flex-wrap">
                    <DialogClose
                      render={
                        <Button
                          id={cancelId}
                          variant="secondary"
                          disabled={busy}
                          type="button"
                        >
                          {t('cancel')}
                        </Button>
                      }
                    />
                    <OnlineButton type="submit" disabled={!matches || busy}>
                      {t('retireTitle')}
                    </OnlineButton>
                  </div>
                </form>
              </>
            )}
            <p role="status" className="wrap-anywhere">
              {state === 'confirm' ? null : t(`state.${state}`)}
            </p>
            {retired && (
              <div className="gap-space-2 flex flex-wrap">
                <DialogClose
                  render={
                    <Button id={cancelId} variant="secondary">
                      {t('close')}
                    </Button>
                  }
                />
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
      <aside className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border">
        <h2 className="type-title-sm">{t('about')}</h2>
        <p className="type-body-small text-text-secondary">{t('aboutBody')}</p>
      </aside>
    </div>
  );
}
