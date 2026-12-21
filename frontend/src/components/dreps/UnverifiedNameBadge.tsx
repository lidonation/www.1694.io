import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';

/** Marks a DRep name read from metadata that no longer matches its on-chain hash. */
export function UnverifiedNameBadge() {
  const t = useTranslations('common');
  const help = t('drepNameUnverifiedHelp');
  return (
    <span title={help} data-unverified-name="" className="shrink-0">
      <Badge kind="warning">{t('drepNameUnverified')}</Badge>
      <span className="sr-only">{help}</span>
    </span>
  );
}
