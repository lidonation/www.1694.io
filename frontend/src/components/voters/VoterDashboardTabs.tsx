'use client';
import { useLocale, useTranslations } from 'next-intl';
import { RouteNavigation } from '@/components/ui/RouteNavigation';

export default function VoterDashboardTabs({ voterId }: { voterId: string }) {
  const locale = useLocale();
  const t = useTranslations('voter');
  const base = `/${locale}/voters/${encodeURIComponent(voterId)}`;
  return (
    <RouteNavigation
      label={t('navigation')}
      items={[
        { label: t('overview'), href: base },
        { label: t('impact'), href: `${base}/impact` },
      ]}
    />
  );
}
