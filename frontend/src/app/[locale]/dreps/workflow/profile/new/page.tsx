'use client';
import { PATHS } from '@/constants/paths';
import NewProfile from '@/components/organisms/NewProfile';
import { NotDRepErrorModal } from '@/components/organisms/NotDRepErrorModal';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import type { ProfileOwnership } from '@/hooks/profileOwnership.types';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { Button } from '@/components/ui/Button';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { profileLookupId } from '@/lib/profileRoute';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import React, { useEffect, useEffectEvent, useState } from 'react';

function EntryMessage({
  kind,
  drepId,
  onRetry,
}: {
  kind: 'invalid' | 'unsupported' | 'unavailable' | 'loading';
  drepId?: string;
  onRetry?: () => void;
}) {
  const t = useTranslations('claimEntry');
  return (
    <div className="bg-surface-raised text-text-primary rounded-large flex w-full max-w-lg flex-col gap-4 p-6 wrap-anywhere">
      <h1 className="type-title-sm">{t(`${kind}Title`)}</h1>
      <p
        className="type-body-small text-text-secondary"
        role={kind === 'unavailable' ? 'alert' : 'status'}
      >
        {t(`${kind}Body`)}
      </p>
      <div className="flex flex-wrap gap-3">
        {onRetry && <Button onClick={onRetry}>{t('retry')}</Button>}
        <Button
          variant="secondary"
          href={drepId ? PATHS.drepProfile(drepId) : PATHS.drepList}
        >
          {t(drepId ? 'back' : 'browse')}
        </Button>
      </div>
    </div>
  );
}

function RegisteredClaimEntry({ drepId }: { drepId: string }) {
  const ownership = useProfileOwnership(drepId);
  const router = useRouter();
  const { dRep, isDRepLoading, isDRepFetching, fetchError, refetch } =
    useGetSingleDRepQuery(drepId);
  // An in-flight read never admits the form, but a background refresh of an
  // already admitted target must not unmount it and drop a picked image.
  const [admitted, setAdmitted] = useState(false);
  if (isDRepLoading || (isDRepFetching && !admitted))
    return <EntryMessage kind="loading" drepId={drepId} />;
  if (
    fetchError?.response?.status === 404 ||
    (!fetchError &&
      dRep?.retired === true &&
      ownership.state !== 'owner-claimed' &&
      ownership.state !== 'checking' &&
      // An ownership lookup failure is not evidence the owner never claimed; the band
      // offers a retry instead of the not-registered step.
      ownership.state !== 'unavailable')
  )
    return (
      <NotDRepErrorModal
        onConfirm={() => router.push(PATHS.drepProfile(drepId))}
        onCancel={() => router.push(PATHS.drepProfile(drepId))}
      />
    );
  if (
    fetchError ||
    !dRep ||
    profileLookupId(dRep.view || '') !== profileLookupId(drepId) ||
    typeof dRep.retired !== 'boolean'
  )
    return (
      <EntryMessage
        kind="unavailable"
        drepId={drepId}
        onRetry={() => void refetch()}
      />
    );
  if (String(dRep.has_script) === 'true')
    return <EntryMessage kind="unsupported" drepId={drepId} />;
  if (dRep.retired && ownership.state === 'checking')
    return <EntryMessage kind="loading" drepId={drepId} />;
  if (!admitted) setAdmitted(true);
  return <OwnedClaimEntry drepId={drepId} ownership={ownership} />;
}

function OwnedClaimEntry({
  drepId,
  ownership,
}: {
  drepId: string;
  ownership: ProfileOwnership;
}) {
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  const { openModal } = useModals();
  const router = useRouter();
  const resolveClaim = useEffectEvent(() => {
    setUserInfo({
      dRepClaimInfo: {
        dRepIDToClaimBech32: drepId,
        isCurrentOwnerOfDRepToClaim: ownership.isOwner,
      },
      ...(ownership.isOwner && {
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.PROFILE]:
            ownership.state === 'owner-claimed' ? 'update' : 'active',
        },
      }),
    });
    if (ownership.state === 'owner-claimed')
      router.replace(PATHS.editDrepProfileFor(drepId));
  });
  useEffect(() => {
    resolveClaim();
  }, [ownership.state, drepId]);

  if (ownership.state === 'owner-unclaimed') {
    if (
      dRepClaimInfo.dRepIDToClaimBech32 !== drepId ||
      !dRepClaimInfo.isCurrentOwnerOfDRepToClaim
    )
      return <EntryMessage kind="loading" drepId={drepId} />;
    return <NewProfile />;
  }
  return (
    <OwnershipBand
      {...ownership}
      drepId={drepId}
      editHref={PATHS.editDrepProfileFor(drepId)}
      onSignIn={() => openModal(ModalType.LOGIN)}
      onRetry={ownership.retry}
    />
  );
}

export default function Page() {
  const params = useSearchParams();
  const drepId = params.get('drep') || '';
  const lookupId = profileLookupId(drepId);
  if (!lookupId) return <EntryMessage kind="invalid" />;
  if (isVotingOptionView(lookupId) || lookupId.startsWith('drep_script'))
    return <EntryMessage kind="unsupported" drepId={drepId} />;
  return <RegisteredClaimEntry key={drepId} drepId={drepId} />;
}
