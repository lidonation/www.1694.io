'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import UpdateProfileStep2 from '@/components/organisms/UpdateProfileStep2';
export default function Page() {
  const {
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32 },
    },
  } = useWallet();
  const currentLocale = useLocale();
  const t = useTranslations('profileEdit');
  const ownership = useProfileOwnership(dRepIDToClaimBech32 ?? '');
  const router = useRouter();
  const proofNeeded = ownership.state === 'owner-unclaimed';
  useEffect(() => {
    if (ownership.state === 'owner-claimed')
      router.replace(`/${currentLocale}/dreps/workflow/profile/update/step1`);
  }, [ownership.state, currentLocale, router]);
  return proofNeeded ? (
    <UpdateProfileStep2 />
  ) : (
    <p role="status">{t('ownershipChecking')}</p>
  );
}
