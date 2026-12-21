'use client';

import { RouteSkeleton } from '@/components/ui/ShapedLoader';
import DynamicDRepProfileCard from '@/components/atoms/DynamicDRepProfileCard';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, useCallback, useRef, type ReactNode } from 'react';
import type { ProfileOverviewChrome } from '@/components/profiles/DRepProfile';
import UnknownDRep from '@/app/[locale]/dreps/[drepid]/not-found';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbNoticeFrame } from '@/components/ui/BreadcrumbRow';
import { Icon } from '@/components/ui/Icon';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useDirectoryReturn } from '@/hooks/useDirectoryReturn';
import { profileKind } from '@/components/profiles/profileStates';
import {
  authoredProfileName,
  profileNameLanguage,
  publicProfileName,
} from '@/lib/profileIdentity';
import { isVotingOptionView } from '@/lib/drepDisplay';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { profileTabFromPath } from '@/lib/profileTabs';
import { Link } from '@/navigation';
import type { SingleDRep } from '../../../../types/api';
import { NotesOwnershipBand } from '../notes/NotesOwnershipBand';
import { UnverifiedNameBadge } from '../UnverifiedNameBadge';
import { ProfileNav } from './ProfileNav';
import { ProfileTabSection } from './ProfileTabSection';

export const ProfileOverviewContext = createContext<{
  drep: SingleDRep;
  drepId: string;
  frame: ProfileOverviewChrome;
} | null>(null);

export function ProfileFrame({
  drepId,
  initialDRep,
  children,
}: {
  drepId: string;
  // The record the server resolved; null when it could not reach the API.
  initialDRep: SingleDRep | null;
  children: ReactNode;
}) {
  const t = useTranslations('profileFrame');
  const profileText = useTranslations('profilePublic');
  const system = useTranslations('system');
  const directoryText = useTranslations('directory.list');
  const pathname = usePathname();
  const { dRep, isDRepLoading, fetchError, refetch } = useGetSingleDRepQuery(
    drepId,
    initialDRep ?? undefined,
  );
  const metadataMissing =
    dRep?.metadata?.json_metadata === null ||
    dRep?.metadata?.json_metadata === undefined;
  const { metadata } = useGetDRepMetadataQuery(
    dRep && profileKind(dRep) !== 'automatic' && metadataMissing ? drepId : '',
  );
  // The list view this DRep was opened from in this tab (#298); following
  // either link back restores the person's place in it.
  const directory = useDirectoryReturn(drepId);

  const lookup = Boolean(dRep && !isVotingOptionView(dRep.view));
  const { ref, result } = useVisibleAdaHandle(lookup ? dRep?.view : null, {
    pageKey: drepId,
  });
  const headingBlock = useRef<HTMLHeadingElement | null>(null);
  const headingRef = useCallback(
    (node: HTMLHeadingElement | null) => {
      headingBlock.current = node;
      ref(node);
    },
    [ref],
  );

  if (!dRep && isDRepLoading)
    return <RouteSkeleton shape="profile" label={system('loadingDReps')} />;
  if (!dRep && fetchError?.response?.status === 404)
    return <UnknownDRep key={drepId} />;

  const tab = profileTabFromPath(pathname);
  const resolvedDRep =
    dRep && metadataMissing && metadata
      ? { ...dRep, metadata: { json_metadata: metadata } }
      : dRep || ({ view: drepId } as SingleDRep);
  const language = profileNameLanguage(resolvedDRep);
  const authored = authoredProfileName(resolvedDRep);
  const unverifiedName =
    lookup && !authored
      ? dRep?.unverified_name?.trim() || undefined
      : undefined;
  const name =
    unverifiedName ??
    publicProfileName(resolvedDRep, profileText('noName'), {
      abstain: directoryText('abstain'),
      noConfidence: directoryText('noConfidence'),
    });
  const handle = parseDisplayHandle(result?.handle);
  const replaceName = lookup && !authored && !unverifiedName;
  // A usable handle stands in for a missing name in the breadcrumb too (#752).
  // Plain text there; the chip lives in the heading.
  const trailHandle = replaceName && handle ? handle.full : undefined;
  const heading = (
    <h1
      ref={headingRef}
      className={cx(
        'type-title-xl max-w-full min-w-0 wrap-anywhere',
        replaceName
          ? 'grid w-full items-center'
          : lookup && 'flex w-full items-center gap-2',
      )}
      translate={language === undefined ? undefined : 'no'}
      lang={language}
    >
      <span
        translate={language === undefined ? undefined : 'no'}
        aria-hidden={replaceName && handle ? true : undefined}
        className={cx(
          'min-w-0',
          replaceName && 'col-start-1 row-start-1',
          replaceName && handle && 'invisible',
        )}
      >
        {name}
      </span>
      {unverifiedName && <UnverifiedNameBadge cardRef={headingBlock} />}
      {lookup && (
        <StableHandleSlot
          handle={handle}
          size="label"
          compact={!replaceName}
          className={replaceName ? 'col-start-1 row-start-1' : undefined}
        />
      )}
    </h1>
  );
  const navigation = <ProfileNav drepId={drepId} current={tab} />;
  const sectionTitle = t(`tabs.${tab}`);
  const overview = tab === 'profile' && dRep;

  return (
    <BreadcrumbNoticeFrame
      data-profile-frame=""
      data-content-reveal
      className="text-text-primary gap-space-5 py-space-6 flex min-w-0 flex-col"
      trail={
        <Breadcrumbs
          items={[
            { label: system('home'), href: routes.home },
            {
              label: system('dreps'),
              href: directory.href,
              onClick: directory.onClick,
            },
            {
              label: trailHandle ?? name,
              // zxx: no linguistic content, so translators leave the handle alone.
              sourceLanguage: trailHandle === undefined ? language : 'zxx',
            },
          ]}
        />
      }
    >
      <div className="gap-space-3 flex min-w-0 flex-col items-start">
        <Link
          href={directory.href}
          onClick={directory.onClick}
          data-profile-back=""
          className={cx(
            'type-label text-action-primary rounded-small ui-hover:underline inline-flex items-center gap-1 underline-offset-4',
            focusRing,
          )}
        >
          <Icon name="chevron-left" size={16} />
          {t('back')}
        </Link>
        {!overview && !dRep && heading}
      </div>
      {overview ? (
        <ProfileOverviewContext
          value={{
            drep: overview,
            drepId,
            frame: { heading, navigation, sectionTitle },
          }}
        >
          {children}
        </ProfileOverviewContext>
      ) : (
        <>
          {dRep ? (
            <DynamicDRepProfileCard
              drep={resolvedDRep}
              voterId={drepId}
              frame={{
                heading,
                navigation,
                sectionTitle,
                band:
                  tab === 'notes' ? (
                    <NotesOwnershipBand drepId={drepId} />
                  ) : undefined,
              }}
              content={children}
            />
          ) : (
            <>
              {navigation}
              <ProfileTabSection title={sectionTitle}>
                <div data-system-page="error" className="max-w-[40rem]">
                  <StatePanel
                    title={t('couldNotLoad')}
                    actions={[
                      {
                        onClick: () => void refetch(),
                        children: system('tryAgain'),
                      },
                    ]}
                  >
                    <Alert kind="warning" title={system('loadReason')}>
                      {system('settingsSafe')}
                    </Alert>
                  </StatePanel>
                </div>
              </ProfileTabSection>
            </>
          )}
        </>
      )}
    </BreadcrumbNoticeFrame>
  );
}
