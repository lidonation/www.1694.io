'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { draftOwner } from '@/lib/accountDrafts';
import { retireProfileDraft, type ProfileDraftScope } from '@/lib/profileDraft';
import type { ProfileOperation } from '@/lib/profileOperation.types';
import {
  followProfileOperation,
  readProfileOperation,
  reconcileProfileOperation,
  profileOperationSelectionKey,
} from '@/lib/profileOperation';
import { PATHS } from '@/constants/paths';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
} from '@/constants/urls';
import { publishedProfileSources } from '@/lib/profilePublication';
import { useRouter } from '@/navigation';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { ExplorerLink } from '@/components/ui/ExternalLink';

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
      <section className="p-space-5">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p>{t('signInBody')}</p>
        <OnlineButton onClick={() => requestSignIn()}>
          {t('signIn')}
        </OnlineButton>
      </section>
    );
  if (owner.network !== CONFIGURED_NETWORK_ID)
    return (
      <section className="p-space-5">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p>{t('networkBody')}</p>
      </section>
    );
  return scope ? (
    <SubmissionSession key={JSON.stringify(scope)} scope={scope} />
  ) : (
    <section className="p-space-5">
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
  const { replace } = useRouter();
  // Until it is on chain, the confirmation page is where to follow it.
  useEffect(() => {
    const page = followProfileOperation(operation);
    if (page) replace(page);
  }, [operation, replace]);
  // On chain: this page waits for the site's own profile data to catch up.
  const awaiting = operation?.state === 'confirmed';
  useEffect(() => {
    if (!awaiting) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 2000;
    const check = async () => {
      try {
        const next = await reconcileProfileOperation(
          scope,
          publishedProfileSources,
        );
        if (current) setOperation(next);
      } catch {
        if (current) setStorageFailed(true);
      } finally {
        if (current) {
          setChecking(false);
          timer = setTimeout(() => void check(), delay);
          delay = Math.min(delay * 2, 30000);
        }
      }
    };
    void check();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [operation?.id, awaiting, refresh, scope]);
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
  const profile = PATHS.drepProfile(scope.drepId);
  const review = PATHS.reviewDrepProfileFor(scope.drepId);
  const preSend = operation && !operation.txHash;
  const returnToReview =
    operation && (preSend || ['rejected', 'expired'].includes(operation.state));
  let statusMessage = t('empty');
  if (!loaded) statusMessage = t('loading');
  else if (storageFailed) statusMessage = t('storageFailed');
  else if (operation) statusMessage = t(`body.${operation.state}`);
  return (
    <section
      className="text-text-primary wide:max-w-[47rem] gap-space-5 px-space-4 py-space-5 mx-auto flex w-full max-w-4xl min-w-0 flex-col"
      data-profile-operation={operation?.state ?? 'none'}
    >
      <header>
        <p className="type-label text-text-secondary mb-space-3">
          {t('title')}
        </p>
        <h1 className="type-title-xl">
          {operation ? t(`states.${operation.state}`) : t('title')}
        </h1>
      </header>
      <p role="status" aria-atomic="true">
        {statusMessage}
      </p>
      {operation ? (
        <>
          <dl className="border-border-subtle bg-surface-sunken gap-space-3 p-space-5 rounded-medium grid min-w-0 border">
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
          <div className="gap-space-3 flex max-w-full flex-wrap">
            {awaiting ? (
              <Button
                pending={checking}
                pendingLabel={t('checking')}
                onClick={() => {
                  setChecking(true);
                  setRefresh((n) => n + 1);
                }}
              >
                {t('refresh')}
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
                  href={PATHS.editDrepProfileFor(scope.drepId)}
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
