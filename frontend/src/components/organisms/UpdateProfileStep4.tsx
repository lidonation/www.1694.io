'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileDraft } from '@/hooks/useProfileDraft';
import { getProfileLimits, type ProfileLimits } from '@/lib/profileLimits';
import { profileMetadataIssues } from '@/lib/profileMetadataMerge';
import { draftOwner } from '@/lib/accountDrafts';
import { downloadJson } from '@/lib/jsonutils';
import { PATHS } from '@/constants/paths';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
} from '@/constants/urls';
import { getSingleDRepViaVoterId } from '@/services/requests/getSingleDrepViaVoterId';
import {
  reviewDocument,
  profileReviewRows,
  blankReviewValue,
  reviewValue,
  prepareProfileReview,
} from '@/lib/profileReview';
import type {
  PreparedProfileReview,
  ReviewDocument,
} from '@/lib/profileReview.types';
import { useProfileValidationMessage } from '@/hooks/useProfileValidationMessage';
import { sourceLanguage } from '@/lib/sourceLanguage';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { StatePanel } from '@/components/ui/StatePanel';
import SubmitMetadataModal from '../atoms/SubmitMetadataModal';

type Published = { hash: string | null; document: ReviewDocument | null };
async function readPublished(id: string): Promise<Published> {
  const data = await getSingleDRepViaVoterId(id);
  if (!data || !('metadata' in data)) throw new Error('Missing anchor');
  if (data.metadata === null) return { hash: null, document: null };
  const { hash, json_metadata: document } = data.metadata ?? {};
  if (
    typeof hash !== 'string' ||
    !hash ||
    !document?.body ||
    typeof document.body !== 'object' ||
    Array.isArray(document.body)
  )
    throw new Error('Incomplete published metadata');
  return { hash, document };
}

export default function UpdateProfileStep4() {
  const { isAuthenticated, isAuthenticating, requestSignIn } = useAuth();
  const {
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32 },
    },
  } = useWallet();
  const t = useTranslations('profileReview');
  const owner = draftOwner();
  if (isAuthenticating) return <p>{t('checking')}</p>;
  if (!isAuthenticated || !owner)
    return (
      <StatePanel headingLevel={1} title={t('sessionTitle')}>
        <p>{t('sessionBody')}</p>
        <OnlineButton onClick={() => requestSignIn()}>
          {t('signIn')}
        </OnlineButton>
      </StatePanel>
    );
  if (owner.network !== CONFIGURED_NETWORK_ID)
    return (
      <StatePanel headingLevel={1} title={t('networkTitle')}>
        <p>{t('networkBody')}</p>
      </StatePanel>
    );
  if (!dRepIDToClaimBech32)
    return (
      <StatePanel headingLevel={1} title={t('chooseProfile')}>
        <Button variant="secondary" href={PATHS.editDrepProfile}>
          {t('edit')}
        </Button>
      </StatePanel>
    );
  return (
    <ProfileReview
      key={`${owner.stakeAddress}:${owner.network}:${dRepIDToClaimBech32}`}
      id={dRepIDToClaimBech32}
    />
  );
}

function ProfileReview({ id }: { id: string }) {
  const validationMessage = useProfileValidationMessage();
  const t = useTranslations('profileReview');
  const locale = useLocale();
  const router = useRouter();
  const draft = useProfileDraft(id);
  const stored = draft.draft;
  const [published, setPublished] = useState<Published | null>(null);
  const [failed, setFailed] = useState(false);
  const [limits, setLimits] = useState<ProfileLimits | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<PreparedProfileReview | null>(null);
  const mounted = useRef(false);
  const currentDraft = useRef(stored);
  useEffect(() => {
    currentDraft.current = stored;
  }, [stored]);
  const editLink = PATHS.editDrepProfile;
  const editPath = `/${locale}${editLink}`;
  const profileLink = PATHS.drepProfile(id);
  // A stable handoff keeps the hosting modal from re-preparing on every render.
  const hostingData = useMemo(
    () =>
      prepared ? { jsonld: prepared.document, jsonHash: prepared.hash } : null,
    [prepared],
  );
  useEffect(() => {
    mounted.current = true;
    Promise.all([readPublished(id), getProfileLimits()]).then(
      ([value, policy]) => {
        if (mounted.current) {
          setPublished(value);
          setLimits(policy);
        }
      },
      () => {
        if (mounted.current) setFailed(true);
      },
    );
    return () => {
      mounted.current = false;
    };
  }, [id]);
  useEffect(() => {
    if (draft.ready && !stored) router.replace(editPath);
  }, [draft.ready, stored, router, editPath]);
  const retry = async () => {
    setBusy(true);
    try {
      const [next, policy] = await Promise.all([
        readPublished(id),
        getProfileLimits(),
      ]);
      if (mounted.current) {
        setPublished(next);
        setLimits(policy);
        setFailed(false);
      }
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  if (!draft.ready || !stored) return <p>{t('loadingDraft')}</p>;
  if (failed)
    return (
      <div className="px-space-4 py-space-5 w-full max-w-4xl min-w-0">
        <StatePanel
          headingLevel={1}
          title={t('checkFailed')}
          actions={[
            {
              children: t('retry'),
              onClick: () => void retry(),
              pending: busy,
              pendingLabel: t('checking'),
            },
            {
              children: t('backEditing'),
              href: editLink,
              variant: 'secondary',
            },
          ]}
        >
          <p>{t('checkFailedBody')}</p>
        </StatePanel>
      </div>
    );
  if (!published || !limits) return <p>{t('checking')}</p>;
  const document = reviewDocument(stored, published.document);
  const issues = profileMetadataIssues(document, limits, CONFIGURED_NETWORK_ID);
  if (issues.length)
    return (
      <section className="wide:max-w-[48rem] gap-space-4 p-space-5 mx-auto flex w-full max-w-4xl flex-col">
        <h1 className="type-title-xl">{t('title')}</h1>
        <StatePanel headingLevel={2} title={t('invalidTitle')}>
          <p>{t('invalidBody')}</p>
          <ul>
            {issues.map((issue) => (
              <li key={`${issue.field}:${issue.message}`}>
                {issue.field}: {validationMessage(issue.message, issue.line)}
              </li>
            ))}
          </ul>
        </StatePanel>
        <Button href={editLink} variant="secondary">
          {t('backEditing')}
        </Button>
        <Button disabled>{t('continue')}</Button>
      </section>
    );
  const rows = profileReviewRows(published.document, document, !!stored.image);
  const changed = rows.filter((row) => row.changed);
  const conflict = published.hash !== stored.baseHash;
  const label = (key: string) => {
    if (key.startsWith('references.'))
      return t('linkNumber', { number: Number(key.split('.')[1]) + 1 });
    if (t.has(`fields.${key}`)) return t(`fields.${key}`);
    return key;
  };
  const acceptCurrent = async () => {
    setBusy(true);
    const saved = await draft.save({ ...stored, baseHash: published.hash });
    if (mounted.current) {
      setBusy(false);
      setSaveFailed(!saved);
    }
  };
  const continueReview = async () => {
    const owner = draftOwner();
    if (
      busy ||
      issues.length ||
      !owner ||
      owner.network !== CONFIGURED_NETWORK_ID
    )
      return;
    setBusy(true);
    try {
      const latest = await readPublished(id);
      if (
        !mounted.current ||
        stored !== currentDraft.current ||
        draftOwner()?.stakeAddress !== owner.stakeAddress ||
        draftOwner()?.network !== owner.network
      )
        return;
      setPublished(latest);
      if (latest.hash !== stored.baseHash) return;
      setPrepared(
        prepareProfileReview({ ...owner, drepId: id }, stored, document),
      );
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <section
      aria-labelledby="profile-review-title"
      className="text-text-primary wide:max-w-[47rem] gap-space-5 px-space-4 py-space-5 mx-auto flex w-full max-w-4xl min-w-0 flex-col"
    >
      <header className="gap-space-3 flex min-w-0 flex-col">
        <h1 id="profile-review-title" className="type-title-xl">
          {t('title')}
        </h1>
        <p className="type-body-small break-all">
          {t('drep')}: {id}
        </p>
        <p>
          {t('network')}:{' '}
          {CONFIGURED_NETWORK_NAME || String(CONFIGURED_NETWORK_ID)}
        </p>
      </header>
      {saveFailed ? <p role="alert">{t('saveFailed')}</p> : null}
      {conflict ? (
        <StatePanel headingLevel={2} title={t('conflictTitle')}>
          <p>{t('conflictBody')}</p>
          <div className="mt-space-4 gap-space-3 flex flex-wrap">
            <Button
              variant="secondary"
              onClick={() => void acceptCurrent()}
              disabled={busy}
            >
              {t('reviewCurrent')}
            </Button>
            <Button variant="secondary" href={editLink}>
              {t('backEditing')}
            </Button>
          </div>
        </StatePanel>
      ) : null}
      {!changed.length && !conflict ? (
        <StatePanel headingLevel={2} title={t('noChanges')}>
          <p>{t('noChangesBody')}</p>
          <div className="mt-space-4 gap-space-3 flex flex-wrap">
            <Button href={profileLink} variant="secondary">
              {t('backProfile')}
            </Button>
            <Button href={editLink} variant="secondary">
              {t('edit')}
            </Button>
          </div>
        </StatePanel>
      ) : (
        <>
          {changed.length ? (
            <section aria-labelledby="profile-changes-title">
              <h2 id="profile-changes-title" className="type-title-sm">
                {t('changesTitle')}
              </h2>
              <dl className="mt-space-4 gap-space-4 flex min-w-0 flex-col">
                {changed.map((row) => (
                  <div
                    key={row.key}
                    className="border-border-subtle bg-surface-sunken p-space-4 rounded-medium min-w-0 border"
                  >
                    <dt className="type-label mb-space-3 wrap-anywhere">
                      {label(row.key)}
                    </dt>
                    <dd className="gap-space-4 grid min-w-0 sm:grid-cols-2">
                      {!blankReviewValue(row.before) && (
                        <div className="min-w-0">
                          <span className="type-label text-text-secondary">
                            {t('before')}
                          </span>
                          <p
                            className="mt-space-1 wrap-anywhere whitespace-pre-wrap"
                            translate="no"
                            lang={sourceLanguage(row.before)}
                          >
                            {reviewValue(row.before)}
                          </p>
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="type-label text-text-secondary">
                          {t('after')}
                        </span>
                        <p className="mt-space-1 wrap-anywhere whitespace-pre-wrap">
                          {row.key === 'image' && stored.image ? (
                            t('localPicture')
                          ) : blankReviewValue(row.after) ? (
                            <em>{t('removed')}</em>
                          ) : (
                            <span
                              translate="no"
                              lang={sourceLanguage(row.after)}
                            >
                              {reviewValue(row.after)}
                            </span>
                          )}
                        </p>
                      </div>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          <div className="gap-space-3 flex flex-wrap">
            <Button variant="secondary" href={editLink}>
              {t('backEditing')}
            </Button>
            <Button variant="secondary" href={`${editLink}#advanced-metadata`}>
              {t('advanced')}
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                downloadJson(
                  document as Parameters<typeof downloadJson>[0],
                  'profile-review',
                )
              }
            >
              {t('download')}
            </Button>
          </div>
          <section
            aria-labelledby="publishing-means-title"
            className="border-border-subtle p-space-5 rounded-medium border"
          >
            <h2 id="publishing-means-title" className="type-title-sm">
              {t('meansTitle')}
            </h2>
            <ul className="mt-space-3 gap-space-3 flex list-inside list-disc flex-col">
              <li>{t('public')}</li>
              <li>{t('hosting')}</li>
              <li>{t('transaction')}</li>
            </ul>
            {stored.image ? (
              <p className="mt-space-3">{t('pictureNotice')}</p>
            ) : null}
          </section>
          {!conflict ? (
            <div>
              <Button
                pending={busy}
                disabled={issues.length > 0}
                pendingLabel={t('checking')}
                onClick={() => void continueReview()}
              >
                {t('continue')}
              </Button>
            </div>
          ) : null}
        </>
      )}
      {prepared &&
      hostingData &&
      prepared.draft === stored &&
      !conflict &&
      !issues.length ? (
        <SubmitMetadataModal
          onClose={() => setPrepared(null)}
          reviewTitle={t('hostingTitle')}
          metadataType="drepUpdate"
          drepId={id}
          data={hostingData}
        />
      ) : null}
    </section>
  );
}
