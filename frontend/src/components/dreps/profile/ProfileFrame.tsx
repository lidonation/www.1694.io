'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import UnknownDRep from '@/app/[locale]/dreps/[drepid]/not-found';
import DRepProfileBar from '@/components/atoms/DrepProfileBar';
import { RouteLoading } from '@/components/layout/RouteLoading';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Alert } from '@/components/ui/Alert';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Icon } from '@/components/ui/Icon';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useDirectoryReturn } from '@/hooks/useDirectoryReturn';
import { profileKind } from '@/components/profiles/profileStates';
import { publicProfileName } from '@/components/profiles/profileIdentity';
import { profileTabFromPath } from '@/lib/profileTabs';
import { Link } from '@/navigation';
import type { SingleDRep } from '../../../../types/api';
import { ProfileNav } from './ProfileNav';

const sectionTitleId = 'profile-section-title';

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
  const pathname = usePathname();
  const [barOpen, setBarOpen] = useState(false);
  const { dRep, isDRepLoading, fetchError, refetch } = useGetSingleDRepQuery(
    drepId,
    initialDRep ?? undefined,
  );
  // A record without metadata has it fetched apart, as the profile card does.
  const { metadata } = useGetDRepMetadataQuery(
    dRep &&
      profileKind(dRep) !== 'automatic' &&
      dRep.metadata?.json_metadata == null
      ? drepId
      : '',
  );
  const ownership = useProfileOwnership(drepId);
  // The list view this DRep was opened from in this tab (#298); following
  // either link back restores the person's place in it.
  const directory = useDirectoryReturn(drepId);

  if (!dRep && isDRepLoading) return <RouteLoading />;
  if (!dRep && fetchError?.response?.status === 404)
    return <UnknownDRep key={drepId} />;

  const tab = profileTabFromPath(pathname);
  const name = publicProfileName(
    dRep && dRep.metadata?.json_metadata == null && metadata
      ? { ...dRep, metadata: { json_metadata: metadata } }
      : dRep || ({ view: drepId } as SingleDRep),
    profileText('noName'),
  );
  // Scripted credentials and automatic options have no owner controls (#306).
  const owner =
    !!dRep?.drep_id &&
    profileKind(dRep) === 'drep' &&
    ownership.state === 'owner-claimed';

  return (
    <div
      data-profile-frame=""
      className="text-text-primary gap-space-5 py-space-6 flex min-w-0 flex-col"
    >
      <Breadcrumbs
        items={[
          { label: system('home'), href: routes.home },
          {
            label: system('dreps'),
            href: directory.href,
            onClick: directory.onClick,
          },
          { label: name },
        ]}
      />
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
        <h1 className="type-title-xl max-w-full wrap-anywhere">{name}</h1>
      </div>
      <ProfileNav drepId={drepId} current={tab} />
      <div className="flex min-w-0">
        {owner ? (
          <DRepProfileBar isOpen={barOpen} setIsOpen={setBarOpen} />
        ) : null}
        <section aria-labelledby={sectionTitleId} className="min-w-0 flex-1">
          <h2 id={sectionTitleId} className="sr-only">
            {t(`tabs.${tab}`)}
          </h2>
          {dRep ? (
            children
          ) : (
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
          )}
        </section>
      </div>
    </div>
  );
}
