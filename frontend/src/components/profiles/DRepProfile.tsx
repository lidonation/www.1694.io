'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type { SingleDRep } from '../../../types/api';
import { votingOptionLabel } from '@/lib/drepDisplay';
import { ProfileTabSection } from '@/components/dreps/profile/ProfileTabSection';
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
import { ProfileScorecard } from './ProfileScorecard';
import type { RationaleRateState } from '../../../types/drep-scorecard';
import { ProfileTreasury } from './ProfileTreasury';
import { ProfileParticipation } from '@/components/atoms/ProfileParticipation';
import { authoredProfileName } from '@/lib/profileIdentity';
import { profileKind, type MetadataState } from './profileStates';

export type ProfileOverviewChrome = {
  heading: ReactNode;
  navigation: ReactNode;
  sectionTitle: string;
  /** Owner band shown above the tab navigation (the Notes tab, spec 08). */
  band?: ReactNode;
};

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
    <div className="bg-surface-sunken text-text-secondary rounded-pill tablet:size-18 flex size-14 shrink-0 items-center justify-center overflow-hidden text-2xl">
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
      <LoadingPlaceholder label={t('loadingDetails')}>
        <Skeleton className="h-24 w-full" />
      </LoadingPlaceholder>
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
  claimAction,
  ownerContent,
  participation,
  participationData,
  participationLoading,
  participationFailed,
  rationale,
  frame,
  content,
}: {
  drep: SingleDRep;
  metadataState: MetadataState;
  onRetryMetadata?: () => void;
  onDelegate: () => void;
  delegating?: boolean;
  isDelegated?: boolean;
  claimAction?: ReactNode;
  ownerContent?: ReactNode;
  participation?: ReactNode;
  participationData?: DRepParticipation;
  participationLoading?: boolean;
  participationFailed?: boolean;
  rationale?: RationaleRateState;
  frame?: ProfileOverviewChrome;
  content?: ReactNode;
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
  const primaryId = drep.chain_id
    ? convertHexToCIP129(scripted, drep.chain_id.slice(-56)) || drep.view
    : drep.view;
  const legacyId = drep.view && drep.view !== primaryId ? drep.view : null;
  // Profile tab body; the other tabs pass their own `content`.
  const details = automatic ? (
    <div className="flex max-w-[42.5rem] flex-col gap-4">
      <section className="bg-surface-raised border-border-subtle max-w-[42.5rem] rounded-xl border p-5">
        <h3 className="type-title-md mb-3">{t('howWorks')}</h3>
        <p>
          {drep.view === 'drep_always_abstain'
            ? t('abstainBody')
            : t('noConfidenceBody')}
        </p>
      </section>
      <ProfileScorecard drepId={drep.view || ''} automatic />
    </div>
  ) : (
    <ProfileDetails
      state={metadataState}
      onRetry={onRetryMetadata}
      sourceUrl={drep.metadata_url || drep.metadata?.url}
      identifiers={
        legacyId && (
          <div className="min-w-0">
            <p className="type-caption">{t('legacyId')}</p>
            <DirectoryDRepId id={legacyId} name={name} />
          </div>
        )
      }
      votingCards={
        <>
          <ProfileScorecard
            drepId={drep.view || ''}
            participation={participationData}
            participationLoading={participationLoading}
            participationFailed={participationFailed}
            rationale={rationale}
          />
          {!drep.retired && (
            <ProfileTreasury treasury={drep.profile_metrics?.treasury} />
          )}
        </>
      }
      ownerContent={!scripted && ownerContent}
    />
  );
  return (
    <article
      className="text-text-primary flex min-w-0 flex-col gap-6"
      data-profile-kind={kind}
    >
      <header className="tablet:flex-row tablet:gap-5 flex min-w-0 flex-col items-start gap-4">
        {!automatic && (
          <ProfilePicture
            key={`${image || ''}-${name}`}
            src={image}
            name={authoredName}
          />
        )}
        <div className="grid w-full min-w-0 flex-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,18.75rem)]">
          <div className="flex min-w-0 flex-col items-start gap-1">
            {frame?.heading}
            {!automatic && primaryId && (
              <DirectoryDRepId id={primaryId} name={name} />
            )}
            <div className="flex flex-wrap gap-2">
              <Badge
                kind={drep.retired || !drep.active ? 'neutral' : 'success'}
              >
                {drep.retired || !drep.active ? t('inactive') : t('active')}
              </Badge>
              {drep.retired && <Badge kind="warning">{t('retired')}</Badge>}
              {scripted && !automatic && (
                <Badge kind="info">{t('scripted')}</Badge>
              )}
              {automatic && <Badge kind="info">{t('automatic')}</Badge>}
              {isDelegated && <Badge kind="success">{t('yourDRep')}</Badge>}
            </div>
            {automatic && (
              <p className="type-body-small text-text-secondary">
                {t('automaticExplanation')}
              </p>
            )}
          </div>
          {claimAction ??
            (!isDelegated && (
              <div className="tablet:items-start flex min-w-0 flex-col gap-2 lg:items-end lg:text-end">
                <Button
                  data-profile-delegate=""
                  pending={delegating}
                  pendingLabel={t('preparing')}
                  onClick={onDelegate}
                >
                  {t('delegate')}
                </Button>
                <p className="type-caption text-text-secondary">
                  {publicText('delegationExplanation')}
                </p>
              </div>
            ))}
        </div>
      </header>
      <div className="border-border-subtle before:bg-accent relative min-w-0 border-t pt-4 before:absolute before:start-0 before:-top-0.5 before:h-0.75 before:w-10">
        <ProfileFigures
          drep={drep}
          automatic={automatic}
          participation={
            participation || <ProfileParticipation loading={false} />
          }
        />
      </div>
      {frame?.band}
      {frame?.navigation}
      <ProfileTabSection title={frame?.sectionTitle}>
        {content === undefined ? details : content}
      </ProfileTabSection>
    </article>
  );
}
