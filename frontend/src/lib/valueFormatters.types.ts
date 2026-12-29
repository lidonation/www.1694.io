import type { Preferences } from '@/lib/preferences/types';
import type { AdaContext } from '../../../packages/og-kit/src/format';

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
/** `plain` keeps only the decimals an amount has; `whole` drops them. */
export type MoneyContext = AdaContext | 'plain' | 'whole';
