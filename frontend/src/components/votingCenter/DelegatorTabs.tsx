import { useTranslations } from 'next-intl';
import { Link } from '@/navigation';

export function DelegatorTabs({ record = false }: { record?: boolean }) {
  const t = useTranslations('votingCenter.record');
  const tab =
    'type-label rounded-small px-space-3 py-space-2 aria-[current=page]:bg-surface-sunken aria-[current=page]:font-semibold aria-[current=page]:underline';
  return (
    <nav aria-label={t('navigation')} className="gap-space-2 flex flex-wrap">
      <Link
        href="/voting-center"
        aria-current={!record ? 'page' : undefined}
        className={tab}
      >
        {t('live')}
      </Link>
      <Link
        href="/voting-center/record"
        aria-current={record ? 'page' : undefined}
        className={tab}
      >
        {t('title')}
      </Link>
    </nav>
  );
}
