'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { draftOwner } from '@/lib/accountDrafts';
import { retireProfileDraft, type ProfileDraftScope } from '@/lib/profileDraft';
import type { ProfileOperation } from '@/lib/profileOperation.types';
import {
  readProfileOperation,
  reconcileProfileOperation,
  profileOperationSelectionKey,
} from '@/lib/profileOperation';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
} from '@/constants/urls';
import { checkTxExists } from '@/services/requests/checkTxExists';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import { Button } from '@/components/ui/Button';
import { ExplorerLink } from '@/components/ui/ExternalLink';

async function bounded<T>(work: Promise<T>) {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Status unavailable')),
          15000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
const sources = {
  chain: (hash: string) => bounded(checkTxExists(hash)),
  metadata: async (id: string) => {
    const data = await bounded(getSingleDRepViaVoterId(id));
    return typeof data?.metadata?.hash === 'string' ? data.metadata.hash : null;
  },
};
function subscribeOperationSelection(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener('profile-operation', listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener('profile-operation', listener);
  };
}
function savedSelection(key: string | null): string | null {
  if (!key) return null;
  try {
    const selected = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof selected === 'string' && selected ? selected : null;
  } catch {
    return null;
  }
}
export default function ProfileSubmissionPage() {
  const t = useTranslations('profileSubmission');
  const { isAuthenticated, requestSignIn } = useAuth();
  const owner = draftOwner();
  const selectionKey = owner ? profileOperationSelectionKey(owner) : null;
  const id = useSyncExternalStore(
    subscribeOperationSelection,
    () => savedSelection(selectionKey),
    () => null,
  );
  const scope = useMemo(
    () => (owner && id ? { ...owner, drepId: id } : null),
    [owner, id],
  );
  if (!isAuthenticated || !owner)
    return (
      <section className="p-6">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p>{t('signInBody')}</p>
        <Button onClick={() => requestSignIn()}>{t('signIn')}</Button>
      </section>
    );
  if (owner.network !== CONFIGURED_NETWORK_ID)
    return (
      <section className="p-6">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p>{t('networkBody')}</p>
      </section>
    );
  return scope ? (
    <SubmissionSession key={JSON.stringify(scope)} scope={scope} />
  ) : (
    <section className="p-6">
      <h1 className="type-title-xl">{t('title')}</h1>
      <p>{t('empty')}</p>
    </section>
  );
}
function SubmissionSession({ scope }: { scope: ProfileDraftScope }) {
  const t = useTranslations('profileSubmission');
  const [operation, setOperation] = useState<ProfileOperation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [retireFailed, setRetireFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    const read = () => {
      try {
        setOperation(readProfileOperation(scope));
        setStorageFailed(false);
      } catch {
        setStorageFailed(true);
      }
      setLoaded(true);
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener('profile-operation', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('profile-operation', read);
    };
  }, [scope]);
  useEffect(() => {
    if (
      !operation?.txHash ||
      !['submitted', 'timedOut', 'confirmed'].includes(operation.state)
    )
      return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 2000;
    const check = async () => {
      try {
        const next = await reconcileProfileOperation(scope, sources);
        if (current) setOperation(next);
      } catch {
        if (current) setStorageFailed(true);
      } finally {
        if (current) {
          setChecking(false);
          if (operation.state !== 'timedOut') {
            timer = setTimeout(() => void check(), delay);
            delay = Math.min(delay * 2, 30000);
          }
        }
      }
    };
    void check();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [operation?.id, operation?.state, operation?.txHash, refresh, scope]);
  useEffect(() => {
    if (operation?.state !== 'published') return;
    let current = true;
    void retireProfileDraft(
      scope,
      operation.draftSavedAt,
      operation.draftRevision,
    ).then((retired) => {
      if (current) setRetireFailed(!retired);
    });
    return () => {
      current = false;
    };
  }, [
    operation?.id,
    operation?.state,
    operation?.draftSavedAt,
    operation?.draftRevision,
    scope,
    refresh,
  ]);
  const profile = `/dreps/${encodeURIComponent(scope.drepId)}`;
  const review = `/dreps/workflow/profile/update/step4?drep=${encodeURIComponent(scope.drepId)}`;
  const preSend = operation && !operation.txHash;
  const returnToReview =
    operation && (preSend || ['rejected', 'expired'].includes(operation.state));
  const canCheck =
    operation &&
    ['submitted', 'timedOut', 'confirmed'].includes(operation.state);
  let statusMessage = t('empty');
  if (!loaded) statusMessage = t('loading');
  else if (storageFailed) statusMessage = t('storageFailed');
  else if (operation) statusMessage = t(`body.${operation.state}`);
  return (
    <section
      className="text-text-primary mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-6 px-4 py-6"
      data-profile-operation={operation?.state ?? 'none'}
    >
      <header>
        <p className="type-label text-text-secondary mb-3">{t('title')}</p>
        <h1 className="type-title-xl">
          {operation ? t(`states.${operation.state}`) : t('title')}
        </h1>
      </header>
      <p role="status" aria-atomic="true">
        {statusMessage}
      </p>
      {operation ? (
        <>
          <dl className="border-border-subtle bg-surface-sunken grid min-w-0 gap-3 rounded-lg border p-5">
            <dt className="type-label">{t('drep')}</dt>
            <dd className="font-mono wrap-anywhere">{operation.drepId}</dd>
            <dt className="type-label">{t('network')}</dt>
            <dd>{CONFIGURED_NETWORK_NAME}</dd>
            <dt className="type-label">{t('file')}</dt>
            <dd className="wrap-anywhere">{operation.url}</dd>
            <dt className="type-label">{t('metadataHash')}</dt>
            <dd className="font-mono wrap-anywhere">
              {operation.metadataHash}
            </dd>
            {operation.txHash ? (
              <>
                <dt className="type-label">{t('transaction')}</dt>
                <dd className="font-mono wrap-anywhere">{operation.txHash}</dd>
              </>
            ) : null}
          </dl>
          {operation.txHash ? (
            <ExplorerLink
              kind="transaction"
              id={operation.txHash}
              label={t('explorer')}
            />
          ) : null}
          <p className="type-body-small text-text-secondary">
            {t('hostedNotice')}
          </p>
          {operation.txHash ? (
            <p className="type-body-small text-text-secondary">
              {t('sentNotice')}
            </p>
          ) : null}
          {retireFailed ? <p>{t('draftKept')}</p> : null}
          <div className="flex max-w-full flex-wrap gap-3">
            {canCheck ? (
              <Button
                pending={checking}
                pendingLabel={t('checking')}
                onClick={() => {
                  setChecking(true);
                  setRefresh((n) => n + 1);
                }}
              >
                {t(operation.state === 'confirmed' ? 'refresh' : 'check')}
              </Button>
            ) : null}
            <Button href={profile} variant="secondary">
              {t('viewProfile')}
            </Button>
            {returnToReview && !storageFailed ? (
              <>
                <Button href={review}>
                  {t(
                    preSend && operation.state !== 'blocked'
                      ? 'tryAgain'
                      : 'review',
                  )}
                </Button>
                <Button
                  href={`/dreps/workflow/profile/update/step1?drep=${encodeURIComponent(scope.drepId)}`}
                  variant="secondary"
                >
                  {t('edit')}
                </Button>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
