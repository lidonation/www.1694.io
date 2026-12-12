import { useFormatter } from 'next-intl';
import type { ConstitutionHistory } from '@/lib/constitutionHistory';
import { constitutionEpochDate } from '@/lib/constitutionReader';

/** Long UTC dates as the version card and Version history print them, for a date or for the first day of an epoch. */
export function useConstitutionDates(network: ConstitutionHistory['network']) {
  const format = useFormatter();
  const long = (date: Date) =>
    format.dateTime(date, { dateStyle: 'long', timeZone: 'UTC' });
  return {
    long,
    epoch: (epoch: number) => long(constitutionEpochDate(network, epoch)),
  };
}
