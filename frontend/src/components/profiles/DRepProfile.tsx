'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type { SingleDRep } from '../../../types/api';
import { votingOptionLabel } from '@/lib/drepDisplay';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import DirectoryDRepId from '@/components/molecules/DirectoryDRepId';
import { convertHexToCIP129 } from '@/lib';
import { urls } from '@/constants/urls';
import {
  metadataText,
  ProfileDetails,
  publicMetadataUrl,
} from './ProfileDetails';
import { ProfileFigures } from './ProfileFigures';
import type { DRepParticipation } from '../../../types/profile-api';
import { ProfileVotingRecord } from './ProfileVotingRecord';
import { ProfileTreasury } from './ProfileTreasury';
import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import { authoredProfileName } from '@/lib/profileIdentity';
import { profileKind, type MetadataState } from './profileStates';

function ProfilePicture({ src, name }: { src: string | null; name: string }) {
  const t = useTranslations('profileStates');
  const [broken, setBroken] = useState(false);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toUpperCase() || '—';
  return (
    <div className="bg-surface-sunken text-text-secondary flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-xl text-3xl">
      {src && !broken ? (
        <img
          className="size-full object-cover"
          src={`${urls.baseServerUrl}/dreps/media?assetUrl=${encodeURIComponent(src)}`}
          alt={t('pictureAlt', { name })}
          onError={() => setBroken(true)}
        />
      ) : (
        <span aria-label={t('initialsAlt', { name })}>{initials}</span>
      )}
    </div>
  );
}

// Both render inside the profile frame, which holds the page's h1 and the
// DRep's name, so neither draws a page heading of its own.
export function ProfileChainLoading() {
  const t = useTranslations('profileStates');
  return (
    <div
      data-profile-loading=""
      className="relative grid min-w-0 gap-6 py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
    >
      <LoadingPlaceholder label={t('loadingChain')}>
        <Skeleton className="size-28" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-24 w-full" />
      </LoadingPlaceholder>
      <ProfileDetails state={{ kind: 'loading' }} />
    </div>
  );
}

export function DRepProfile({
  drep,
  metadataState,
  onRetryMetadata,
  onDelegate,
  delegating,
  isDelegated = false,
  ownerContent,
  participation,
  participationData,
  participationLoading,
  participationFailed,
}: {
  drep: SingleDRep;
  metadataState: MetadataState;
  onRetryMetadata?: () => void;
  onDelegate: () => void;
  delegating?: boolean;
  isDelegated?: boolean;
  ownerContent?: ReactNode;
  participation?: ReactNode;
  participationData?: DRepParticipation;
  participationLoading?: boolean;
  participationFailed?: boolean;
}) {
  const t = useTranslations('profileStates');
  const publicText = useTranslations('profilePublic');
  const kind = profileKind(drep);
  const automatic = kind === 'automatic';
  const scripted = kind === 'scripted';
  const body = metadataState.kind === 'present' ? metadataState.body : {};
  // Initials, the copy control and the frame's h1 share one authored name.
  const authoredName = authoredProfileName({
    ...drep,
    metadata: { json_metadata: { body } },
  });
  const name = automatic
    ? votingOptionLabel(drep.view) || t('autoFallback')
    : authoredName || t('noName');
  const imageValue = metadataText(
    (body.image as { contentUrl?: unknown })?.contentUrl,
  );
  const image = /^ipfs:\/\/[a-z0-9]+(?:\/[^\s]*)?$/i.test(imageValue)
    ? imageValue
    : publicMetadataUrl(imageValue);
  return (
    <article
      className="text-text-primary grid min-w-0 gap-6 py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
      data-profile-kind={kind}
    >
      <div className="flex min-w-0 flex-col items-start gap-5 wrap-anywhere lg:col-span-2">
        {!automatic && (
          <ProfilePicture
            key={`${image || ''}-${name}`}
            src={image}
            name={authoredName}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Badge kind={drep.retired || !drep.active ? 'neutral' : 'success'}>
            {drep.retired || !drep.active ? t('inactive') : t('active')}
          </Badge>
          {drep.retired && <Badge kind="warning">{t('retired')}</Badge>}
          {scripted && !automatic && <Badge kind="info">{t('scripted')}</Badge>}
          {automatic && <Badge kind="info">{t('automatic')}</Badge>}
          {isDelegated && <Badge kind="success">{t('yourDRep')}</Badge>}
        </div>
        {automatic && (
          <p className="type-body-small text-text-secondary">
            {t('automaticExplanation')}
          </p>
        )}
        {!isDelegated && (
          <Button
            pending={delegating}
            pendingLabel={t('preparing')}
            onClick={onDelegate}
          >
            {t('delegate')}
          </Button>
        )}
        {!isDelegated && (
          <p className="type-caption text-text-secondary">
            {publicText('delegationExplanation')}
          </p>
        )}
        {!automatic && (
          <section className="border-border-subtle w-full min-w-0 rounded-lg border p-4">
            <h2 className="type-title-sm mb-3">{t('drepId')}</h2>
            {drep.chain_id && (
              <div className="mb-4 min-w-0">
                <p className="type-caption mb-1">CIP-129</p>
                <DirectoryDRepId
                  id={convertHexToCIP129(scripted, drep.chain_id.slice(-56))}
                  name={name}
                />
              </div>
            )}
            <p className="type-caption mb-1">{t('legacyId')}</p>
            <DirectoryDRepId id={drep.view || ''} name={name} />
          </section>
        )}
        {!automatic && !scripted && ownerContent}
      </div>
      <div className="border-border-subtle min-w-0 border-y py-6 lg:col-span-2">
        <ProfileFigures
          drep={drep}
          automatic={automatic}
          participation={
            participation || <ProfileParticipation loading={false} />
          }
        />
      </div>
      <div className="bg-surface-raised border-border-subtle min-w-0 rounded-xl border p-5">
        {automatic ? (
          <section>
            <h2 className="type-title-sm mb-3">{t('howWorks')}</h2>
            <p>
              {drep.view === 'drep_always_abstain'
                ? t('abstainBody')
                : t('noConfidenceBody')}
            </p>
          </section>
        ) : (
          <ProfileDetails
            state={metadataState}
            onRetry={onRetryMetadata}
            sourceUrl={drep.metadata_url || drep.metadata?.url}
          />
        )}
      </div>
      {!automatic && (
        <div className="flex min-w-0 flex-col gap-6">
          <ProfileVotingRecord
            drepId={drep.view || ''}
            data={participationData}
            loading={participationLoading}
            failed={participationFailed}
          />
          {!drep.retired && (
            <ProfileTreasury treasury={drep.profile_metrics?.treasury} />
          )}
        </div>
      )}
    </article>
  );
}
