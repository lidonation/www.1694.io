import type { Preferences } from '@/lib/preferences/types';

// Shared with the OG renderer (#803), next to the formatters that use them.
export type {
  AdaContext,
  AmountValue,
} from '../../../packages/og-kit/src/format';
export type InstantValue = Date | number | string | null | undefined;
export type FormattingPreferences = Pick<
  Preferences,
  'adaAmounts' | 'dates' | 'timeOfDay'
>;
