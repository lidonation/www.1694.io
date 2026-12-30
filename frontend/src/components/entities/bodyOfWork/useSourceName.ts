import { useTranslations } from 'next-intl';
import type { AwardSource } from '@/lib/entityBodyOfWork';

const names: Record<Exclude<AwardSource, 'cardano-treasury'>, string> = {
  'intersect-grants': 'Intersect',
  alphagrowth: 'AlphaGrowth',
  'cardano-builder-dao': 'Cardano Builder DAO',
  amaru: 'Amaru',
  'project-catalyst': 'Project Catalyst',
};

/** Programmes keep their own names in every language; only the treasury is translated. */
export function useSourceName() {
  const t = useTranslations('entityBodyOfWork.sources');
  return (source: AwardSource) =>
    source === 'cardano-treasury' ? t('treasury') : names[source];
}
