'use client';
import { useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

export function ProfileHostingEntry() {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations('profileHosting');
  useEffect(() => {
    router.replace(`/${locale}/dreps/workflow/profile/update/hosting`);
  }, [locale, router]);
  return <p role="status">{t('opening')}</p>;
}
