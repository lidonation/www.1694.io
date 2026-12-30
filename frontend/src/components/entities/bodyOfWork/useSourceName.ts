import { useTranslations } from 'next-intl';
import { programmeNames, type AwardSource } from '@/lib/entityBodyOfWork';

/** Only the treasury's name is translated. */
export function useSourceName() {
  const t = useTranslations('entityBodyOfWork.sources');
  return (source: AwardSource) =>
    source === 'cardano-treasury' ? t('treasury') : programmeNames[source];
}
