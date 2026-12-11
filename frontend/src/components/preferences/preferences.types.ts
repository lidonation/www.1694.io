import type { Locale } from '@/constants/locales';
import type { Preferences } from '@/lib/preferences/types';

export interface PreferencesEntryProps {
  mobile?: boolean;
}

export interface PreferencesDialogProps {
  governanceActionsAvailable?: boolean;
}

export interface PreferencesDialogState {
  readonly open: boolean;
  readonly mobile: boolean;
  readonly opener: HTMLElement | null;
  readonly undo: Readonly<Preferences> | null;
  readonly undoLocale: Locale | null;
  readonly announcement: 'saved' | 'reset' | null;
  readonly revision: number;
}
