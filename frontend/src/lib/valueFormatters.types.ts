import type { Preferences } from '@/lib/preferences/types';

export type AdaContext = 'list' | 'headline' | 'signing';
export type AmountValue = number | bigint | string | null | undefined;
export type InstantValue = Date | number | string | null | undefined;
export type FormattingPreferences = Pick<
  Preferences,
  'adaAmounts' | 'dates' | 'timeOfDay'
>;
