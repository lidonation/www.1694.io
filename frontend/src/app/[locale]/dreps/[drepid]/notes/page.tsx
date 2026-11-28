import { getTranslations } from 'next-intl/server';
import { ComingLater } from '@/components/layout/ComingLater';
import { profileDisplayName } from '@/lib/drepDisplay';
import {
  loadPublicDRep,
  profileTabMetadata,
  type ProfileRouteParams,
} from '@/lib/profileMetadata';

type PageProps = { params: ProfileRouteParams };

export function generateMetadata({ params }: PageProps) {
  return profileTabMetadata(params, 'notes');
}

// A placeholder until UI Build 9.8 lists the DRep's notes here. It requests
// no notes and shows no count.
export default async function ProfileNotesPage({ params }: PageProps) {
  const { locale, drepid } = await params;
  const [t, result] = await Promise.all([
    getTranslations({ locale, namespace: 'profileFrame' }),
    loadPublicDRep(drepid),
  ]);
  return (
    <ComingLater
      embedded
      badge={t('notesBadge')}
      title={t('tabs.notes')}
      description={t('notesSoon', {
        name: profileDisplayName(
          result.status === 'found' ? result.drep : null,
          drepid,
        ),
      })}
    />
  );
}
